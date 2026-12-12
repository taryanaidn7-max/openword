import * as THREE from 'three';
import { ColliderBox, InteractZone } from './types';
import { getPBRMat, createTrainSet, TrainInstance } from './AssetBuilder';
import {
  ChunkManager,
  InteriorBounds,
  TRAIN_STATIONS,
  getWorldGroundHeight,
  sampleRailAtDist,
} from './ChunkManager';

export type { InteriorBounds };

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
  train: TrainInstance;
  gateArms: THREE.Group[];
  warningLights: THREE.MeshStandardMaterial[];
  isGateClosed: boolean;
  trainDist: number;
  dwellTimer: number;
  stoppedAtStationId: string | null;
  trainX: number;
  trainZ: number;
  railZ: number;
}

export interface WorldContext {
  colliders: ColliderBox[];
  interiors: InteriorBounds[];
  interactZones: InteractZone[];
  trafficLights: TrafficLightGroup[];
  railway: RailwaySystem;
  waterMesh: THREE.Mesh;
  streetLightBulbs: THREE.MeshStandardMaterial[];
  clouds: THREE.Group;
  chunkManager: ChunkManager;
  getGroundHeight: (x: number, z: number) => number;
  getAllActiveColliders: () => ColliderBox[];
  getAllActiveInteriors: () => InteriorBounds[];
}

/**
 * Generates the core city landmarks, enterable buildings, lakes, bridges, beach cove,
 * railway, and initializes the ChunkManager that streams terrain, outer highways,
 * countryside districts, and varied foliage as the player explores.
 */
export function buildOpenWorld(scene: THREE.Scene): WorldContext {
  const colliders: ColliderBox[] = [];
  const interiors: InteriorBounds[] = [];
  const interactZones: InteractZone[] = [];
  const trafficLights: TrafficLightGroup[] = [];
  const streetLightBulbs: THREE.MeshStandardMaterial[] = [];

  const getGroundHeight = getWorldGroundHeight;

  // 1. Initialize Crash-Bandicoot/GTA-style Chunk Streaming Manager
  const chunkManager = new ChunkManager(scene);
  chunkManager.update(0, 14);

  // 2. Eastern Lake Basin & Animated 3D Water (Positioned safely at X = 108, Z = 20)
  const sandShoreGeo = new THREE.CircleGeometry(42, 36);
  sandShoreGeo.rotateX(-Math.PI / 2);
  const sandMat = getPBRMat('sand', 0xe2c792, 0.85, 0.05);
  const sandShore = new THREE.Mesh(sandShoreGeo, sandMat);
  sandShore.position.set(106, 0.02, 20);
  sandShore.receiveShadow = true;
  scene.add(sandShore);

  // River Channel flowing North under the Bridge at (x=60, z=-40)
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

  // Main Lake Water
  const lakeGeo = new THREE.CircleGeometry(36, 36);
  lakeGeo.rotateX(-Math.PI / 2);
  const waterMesh = new THREE.Mesh(lakeGeo, waterMat);
  waterMesh.position.set(108, 0.04, 20);
  scene.add(waterMesh);

  colliders.push({
    minX: 92,
    maxX: 142,
    minZ: -10,
    maxZ: 50,
    tag: 'lake_deep_water',
  });

  // 3. Wooden Fishing Pier / Dock at (78, 22)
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

  // 3b. SOUTHERN COASTAL BEACH, PROMENADE & JETSKI MARINA (Z = 110 to 150)
  const beachGroup = new THREE.Group();

  // Golden Sand Shoreline
  const beachSandGeo = new THREE.PlaneGeometry(190, 24);
  beachSandGeo.rotateX(-Math.PI / 2);
  const beachSandMat = getPBRMat('beachSand', 0xf0c068, 0.9, 0.02);
  const beachSand = new THREE.Mesh(beachSandGeo, beachSandMat);
  beachSand.position.set(0, 0.03, 124);
  beachSand.receiveShadow = true;
  beachGroup.add(beachSand);

  // Coastal Ocean Water Plane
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

  // Shore Foam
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

  // Elevated Wooden Boardwalk along shore
  const boardwalkMat = getPBRMat('boardwalk', 0xb45309, 0.75, 0.05);
  const boardwalkDeck = new THREE.Mesh(
    new THREE.BoxGeometry(164, 0.35, 7.5),
    boardwalkMat
  );
  boardwalkDeck.position.set(0, 0.45, 112);
  boardwalkDeck.receiveShadow = true;
  beachGroup.add(boardwalkDeck);

  for (let bx = -78; bx <= 78; bx += 6) {
    const bPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.15, 1.2, 6),
      woodMat
    );
    bPost.position.set(bx, 1.05, 115.5);
    beachGroup.add(bPost);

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

  // Beach Fishing Pier extending into ocean at X = 0 (Z = 114 to 138)
  const beachPier = new THREE.Mesh(
    new THREE.BoxGeometry(6.2, 0.38, 24),
    woodMat
  );
  beachPier.position.set(0, 0.55, 126);
  beachPier.castShadow = true;
  beachPier.receiveShadow = true;
  beachGroup.add(beachPier);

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

  const pierBench = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.4, 0.8), woodMat);
  pierBench.position.set(0, 0.9, 137);
  beachGroup.add(pierBench);

  const lifeBuoy = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.14, 8, 16),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 })
  );
  lifeBuoy.position.set(2.8, 1.2, 137);
  beachGroup.add(lifeBuoy);

  interactZones.push({
    id: 'zone_beach_fishing',
    label: 'Dermaga Pantai Tropis - Tekan MEMANCING / INTERAKSI (E)',
    type: 'fishing',
    x: 0,
    z: 135,
    radius: 9.0,
  });

  // Tropical Palm Trees along beach shore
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
    trunk.rotation.z = pIdx % 2 === 0 ? 0.12 : -0.12;
    trunk.castShadow = true;
    palm.add(trunk);

    for (let f = 0; f < 5; f++) {
      const frond = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.8, 4), palmFrondMat);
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

  // Beach Umbrellas & Sun Loungers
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

    const uPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 6), beachWhiteMat);
    uPole.position.y = 1.4;
    umb.add(uPole);

    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(2.1, 1.2, 8),
      getPBRMat(`umb_${uIdx}`, umbrellaColors[uIdx % umbrellaColors.length], 0.6, 0.1)
    );
    canopy.position.y = 2.7;
    canopy.castShadow = true;
    umb.add(canopy);

    const lounger = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 2.1), beachWhiteMat);
    lounger.position.set(0.8, 0.15, 0.2);
    umb.add(lounger);

    beachGroup.add(umb);
  });

  // Maritime Safety Buoys along water boundary (Z = 146 & X = +/- 92)
  const buoyMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3, metalness: 0.2 });
  const buoyWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });

  for (let bx = -90; bx <= 90; bx += 10) {
    const buoy = new THREE.Group();
    buoy.position.set(bx, 0.25, 146);
    const bMesh1 = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.6, 8), buoyMat);
    const bMesh2 = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.25, 8), buoyWhiteMat);
    bMesh2.position.y = 0.15;
    buoy.add(bMesh1, bMesh2);
    beachGroup.add(buoy);
  }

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

  // Starting Beach Cove Ocean Collider (only covers the cove bay so outer highways explore infinitely south)
  colliders.push({
    minX: -96,
    maxX: 96,
    minZ: 147,
    maxZ: 164,
    tag: 'ocean_boundary_barrier',
  });

  // 4. Core City Road Network with Markings & Zebra Crossings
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

    const sw = new THREE.Mesh(new THREE.BoxGeometry(w + 2.6, 0.14, d + 2.6), sidewalkMat);
    sw.position.set(x, 0.07, z);
    sw.receiveShadow = true;
    roadGroup.add(sw);

    const rMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), roadMat);
    rMesh.rotation.x = -Math.PI / 2;
    rMesh.position.set(x, 0.16, z);
    rMesh.receiveShadow = true;
    roadGroup.add(rMesh);

    const numDashes = Math.max(1, Math.floor(length / 7));
    for (let i = -numDashes / 2; i < numDashes / 2; i++) {
      const dashW = isNorthSouth ? 0.25 : 3.2;
      const dashD = isNorthSouth ? 3.2 : 0.25;
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(dashW, dashD), lineYellowMat);
      dash.rotation.x = -Math.PI / 2;
      const offset = (i + 0.5) * 7;
      dash.position.set(isNorthSouth ? x : x + offset, 0.18, isNorthSouth ? z + offset : z);
      roadGroup.add(dash);
    }

    scene.add(roadGroup);
  };

  // Inner Grid Roads
  createRoadSegment(-40, 0, 210, 12, true);
  createRoadSegment(0, 0, 210, 12, true);
  createRoadSegment(40, 0, 210, 12, true);

  createRoadSegment(0, -40, 180, 12, false);
  createRoadSegment(0, 0, 160, 12, false);
  createRoadSegment(0, 40, 160, 12, false);

  createRoadSegment(60, -72, 18, 11, true);
  createRoadSegment(60, 12, 56, 11, true);

  // Outer Ring Road around Core City
  createRoadSegment(0, -105, 210, 12, false);
  createRoadSegment(0, 105, 210, 12, false);
  createRoadSegment(-105, 0, 210, 12, true);
  createRoadSegment(105, 0, 210, 12, true);

  // Connectors from inner streets to Ring Road
  createRoadSegment(-40, -90, 30, 12, true);
  createRoadSegment(0, -90, 30, 12, true);
  createRoadSegment(40, -90, 30, 12, true);

  createRoadSegment(-40, 90, 30, 12, true);
  createRoadSegment(0, 90, 30, 12, true);
  createRoadSegment(40, 90, 30, 12, true);

  createRoadSegment(-90, -40, 30, 12, false);
  createRoadSegment(-90, 0, 30, 12, false);
  createRoadSegment(-90, 40, 30, 12, false);

  createRoadSegment(85, -40, 40, 12, false);
  createRoadSegment(85, 40, 40, 12, false);

  // -------------------------------------------------------------
  // OPEN DRIVE-THROUGH MOUNTAIN PASS TUNNELS TO EXPANDED GTA MAP
  // Terowongan Barat (X = -112..-135, Z = 0) & Terowongan Utara (X = 0, Z = -112..-135)
  // Sekarang terbuka penuh agar pemain bisa melaju menembus gunung ke peta pedesaan luas!
  // -------------------------------------------------------------
  const tunnelConcreteMat = getPBRMat('tunnelConc', 0x334155, 0.7, 0.2);
  const tunnelStripeMat = getPBRMat('tunnelStripe', 0xf59e0b, 0.3, 0.1);

  const createDriveThroughTunnel = (
    tx: number,
    tz: number,
    rotationY: number
  ) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, 0, tz);
    tGroup.rotation.y = rotationY;

    // Road floor through tunnel
    const tRoad = new THREE.Mesh(new THREE.PlaneGeometry(12, 26), roadMat);
    tRoad.rotation.x = -Math.PI / 2;
    tRoad.position.set(0, 0.16, -12);
    tGroup.add(tRoad);

    // Side concrete walls (hollow inside so vehicles drive right through!)
    for (const sx of [-7.5, 7.5]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 7.2, 24), tunnelConcreteMat);
      wall.position.set(sx, 3.6, -12);
      wall.castShadow = true;
      tGroup.add(wall);

      // Flanking grassy mountain hills beside the tunnel (never blocking the road)
      const hill = new THREE.Mesh(
        new THREE.ConeGeometry(13, 14, 8),
        getPBRMat('tunnelMountain', 0x274e31, 0.85, 0.05)
      );
      hill.position.set(sx * 1.9, 6.8, -12);
      tGroup.add(hill);
    }

    // Tunnel roof slab above roadway
    const roof = new THREE.Mesh(new THREE.BoxGeometry(18, 2.0, 24), tunnelConcreteMat);
    roof.position.set(0, 7.4, -12);
    roof.castShadow = true;
    tGroup.add(roof);

    // Warm overhead lights inside tunnel
    for (const lz of [-4, -12, -20]) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(4.5, 0.18, 1.4),
        getPBRMat('tLight', 0xfef08a, 0.2, 0.1, 0xfef08a, 1.4)
      );
      strip.position.set(0, 6.3, lz);
      tGroup.add(strip);
    }

    // Warning stripes at both ends of tunnel arch
    for (const sz of [0.2, -24.2]) {
      const signBoard = new THREE.Mesh(new THREE.BoxGeometry(14, 1.1, 0.4), tunnelStripeMat);
      signBoard.position.set(0, 7.5, sz);
      tGroup.add(signBoard);
    }

    scene.add(tGroup);
  };

  // West Highway Tunnel (drives out to West Valley Highway)
  createDriveThroughTunnel(-111, 0, Math.PI / 2);
  // North Express Tunnel (drives out to North Highland Freeway)
  createDriveThroughTunnel(0, -111, 0);

  // Side wall colliders for West Tunnel
  colliders.push(
    { minX: -136, maxX: -110, minZ: -9.5, maxZ: -6.2, tag: 'tunnel_wall' },
    { minX: -136, maxX: -110, minZ: 6.2, maxZ: 9.5, tag: 'tunnel_wall' }
  );
  // Side wall colliders for North Tunnel
  colliders.push(
    { minX: -9.5, maxX: -6.2, minZ: -136, maxZ: -110, tag: 'tunnel_wall' },
    { minX: 6.2, maxX: 9.5, minZ: -136, maxZ: -110, tag: 'tunnel_wall' }
  );

  // Zebra Crossings at central intersections
  const addZebraCrossing = (cx: number, cz: number, isNS: boolean) => {
    for (let s = -4; s <= 4; s += 1.6) {
      const zw = isNS ? 0.8 : 2.8;
      const zd = isNS ? 2.8 : 0.8;
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(zw, zd), lineWhiteMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(isNS ? cx + s : cx, 0.19, isNS ? cz : cz + s);
      scene.add(stripe);
    }
  };

  const intersections = [
    { x: 0, z: 0 },
    { x: -40, z: 0 },
    { x: 40, z: 0 },
    { x: 0, z: 40 },
    { x: 0, z: -40 },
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
  const railGuardMat = getPBRMat('bridgeRail', 0xf59e0b, 0.4, 0.6);

  const rampLen = Math.hypot(14, 3.8);
  const rampAngle = Math.atan2(3.8, 14);

  const northRamp = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, rampLen), roadMat);
  northRamp.position.set(60, 1.9, -57);
  northRamp.rotation.x = rampAngle;
  bridgeGroup.add(northRamp);

  const centerDeck = new THREE.Mesh(new THREE.BoxGeometry(12, 0.6, 20.4), roadMat);
  centerDeck.position.set(60, 3.8, -40);
  centerDeck.castShadow = true;
  bridgeGroup.add(centerDeck);

  const southRamp = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, rampLen), roadMat);
  southRamp.position.set(60, 1.9, -23);
  southRamp.rotation.x = -rampAngle;
  bridgeGroup.add(southRamp);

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

  // 7. Core City Railway Track, Crossing Gates & 4 Multi-City Train Stations
  const railZ = -70;
  const railGroup = new THREE.Group();
  const gravelBed = new THREE.Mesh(
    new THREE.BoxGeometry(344, 0.18, 4.4),
    getPBRMat('gravel', 0x475569, 0.95, 0.05)
  );
  gravelBed.position.set(0, 0.09, railZ);
  railGroup.add(gravelBed);

  const railSteelMat = getPBRMat('railSteel', 0xcbd5e1, 0.3, 0.85);
  const railBar1 = new THREE.Mesh(new THREE.BoxGeometry(344, 0.14, 0.14), railSteelMat);
  railBar1.position.set(0, 0.24, railZ - 0.9);
  const railBar2 = railBar1.clone();
  railBar2.position.z = railZ + 0.9;
  railGroup.add(railBar1, railBar2);

  // Wooden sleepers via InstancedMesh along core straightaway
  const sleeperGeo = new THREE.BoxGeometry(0.45, 0.12, 2.8);
  const sleeperMesh = new THREE.InstancedMesh(sleeperGeo, woodMat, 138);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 138; i++) {
    dummy.position.set(-170 + i * 2.5, 0.17, railZ);
    dummy.updateMatrix();
    sleeperMesh.setMatrixAt(i, dummy.matrix);
  }
  sleeperMesh.instanceMatrix.needsUpdate = true;
  sleeperMesh.computeBoundingSphere();
  railGroup.add(sleeperMesh);
  scene.add(railGroup);

  const gateArms: THREE.Group[] = [];
  const warningLights: THREE.MeshStandardMaterial[] = [];
  const gateBarMat = getPBRMat('gateRed', 0xef4444, 0.4, 0.2);
  const signalBackMat = getPBRMat('sigBack', 0x0f172a, 0.7, 0.3);

  [-40, 0, 40].forEach((roadX) => {
    [
      { gx: roadX - 6.8, gz: railZ + 4.5, dir: 1 },
      { gx: roadX + 6.8, gz: railZ - 4.5, dir: -1 },
    ].forEach((g) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.8, 8), poleMat);
      post.position.set(g.gx, 1.9, g.gz);
      scene.add(post);

      // Signal backing plate with dual red lights facing traffic
      const backPlate = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.65, 0.16), signalBackMat);
      backPlate.position.set(g.gx, 3.45, g.gz);
      scene.add(backPlate);

      for (const offset of [-0.34, 0.34]) {
        const wMat = new THREE.MeshStandardMaterial({
          color: 0x7f1d1d,
          emissive: 0xef4444,
          emissiveIntensity: 0.12,
        });
        warningLights.push(wMat);
        for (const faceZ of [-0.12, 0.12]) {
          const wBulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), wMat);
          wBulb.position.set(g.gx + offset, 3.45, g.gz + faceZ);
          scene.add(wBulb);
        }
      }

      const armPivot = new THREE.Group();
      armPivot.position.set(g.gx, 1.25, g.gz);
      const armBar = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.18, 0.18), gateBarMat);
      armBar.position.set(g.dir * 3.1, 0, 0);
      armPivot.add(armBar);
      armPivot.rotation.z = g.dir * (Math.PI / 2.2);
      armPivot.userData = { dir: g.dir };
      scene.add(armPivot);
      gateArms.push(armPivot);
    });
  });

  // 7b. Build 4 Grand Train Stations around the Multi-City Railway Loop
  const stationPlatMat = getPBRMat('stPlat', 0xcbd5e1, 0.72, 0.08);
  const stationRoofMat = getPBRMat('stRoof', 0x1d4ed8, 0.45, 0.25);
  const stationTrimMat = getPBRMat('stTrim', 0xf59e0b, 0.3, 0.2, 0xf59e0b, 0.6);

  TRAIN_STATIONS.forEach((st) => {
    const stGroup = new THREE.Group();
    stGroup.position.set(st.x, 0, st.z);
    stGroup.rotation.y = st.rotY;

    const platform = new THREE.Mesh(new THREE.BoxGeometry(22, 0.55, 6.2), stationPlatMat);
    platform.position.set(0, 0.275, 0);
    platform.receiveShadow = true;
    platform.castShadow = true;

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(18, 0.35, 5.2), stationRoofMat);
    canopy.position.set(0, 4.4, -0.3);
    canopy.castShadow = true;

    const signBar = new THREE.Mesh(new THREE.BoxGeometry(10, 0.7, 0.35), stationTrimMat);
    signBar.position.set(0, 4.45, 2.2);

    const kiosk = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 2.4), getPBRMat('stKiosk', 0x334155, 0.6, 0.2));
    kiosk.position.set(-5.5, 1.8, -1.4);
    kiosk.castShadow = true;

    for (const px of [-7.5, 0, 7.5]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 4.0, 8), poleMat);
      pillar.position.set(px, 2.4, -1.8);
      stGroup.add(pillar);
    }

    for (const bx of [1.5, 6.0]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.48, 0.9), woodMat);
      bench.position.set(bx, 0.78, -1.2);
      stGroup.add(bench);
    }

    stGroup.add(platform, canopy, signBar, kiosk);
    scene.add(stGroup);

    interactZones.push({
      id: `zone_${st.id}`,
      label: `${st.name} - Tekan INTERAKSI (E) untuk Naik Kereta Jalan-Jalan`,
      type: 'train_station',
      x: st.x,
      z: st.z,
      radius: 11.5,
    });
  });

  const train = createTrainSet();
  train.group.position.set(0, 0.2, 0);
  scene.add(train.group);

  // 8. Core City Buildings (Solid Towers + Walkable Enterable Buildings with 3D Interiors)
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

  /**
   * Builds a hollow, walkable 3D building with open entrance doorway, polished interior floor,
   * glowing ceiling lamps, upper tower floors (if tall), and custom interior furnishings.
   */
  const addEnterableBuilding = (
    name: string,
    x: number,
    z: number,
    w: number,
    totalH: number,
    d: number,
    wallColor: number,
    roofColor: number,
    accentColor: number,
    floorColor: number,
    doorSide: 'north' | 'south' | 'east' | 'west',
    doorW = 4.6
  ): THREE.Group => {
    const bGroup = new THREE.Group();
    bGroup.position.set(x, 0, z);

    const wallT = 0.6;
    const lobbyH = Math.min(totalH, 6.2);
    const doorH = 3.8;

    const wallMat = getPBRMat('enterWall', wallColor, 0.65, 0.12);
    const innerWallMat = getPBRMat('innerWall', 0xf1f5f9, 0.78, 0.05);
    const floorMat = getPBRMat('enterFloor', floorColor, 0.35, 0.12);
    const ceilingLampMat = getPBRMat('ceilLamp', 0xfef9c3, 0.2, 0.1, 0xfef08a, 1.3);
    const signMat = getPBRMat('enterSign', accentColor, 0.3, 0.2, accentColor, 0.75);
    const glassMat = getPBRMat('enterGlass', 0x7dd3fc, 0.15, 0.4, 0x38bdf8, 0.2);

    // Polished Interior Floor (top surface sits at +0.02m, flush with ground)
    const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, 0.16, d - 0.2), floorMat);
    floorMesh.position.y = -0.06;
    floorMesh.receiveShadow = true;
    bGroup.add(floorMesh);

    // Lobby Ceiling Slab + Warm Ceiling Light Panels
    const ceilSlab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.35, d), innerWallMat);
    ceilSlab.position.y = lobbyH;
    bGroup.add(ceilSlab);

    for (const lx of [-w * 0.22, w * 0.22]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, d * 0.45), ceilingLampMat);
      panel.position.set(lx, lobbyH - 0.2, 0);
      bGroup.add(panel);
    }

    // Helper to build a solid wall or split doorway wall
    const buildWall = (side: 'north' | 'south' | 'east' | 'west') => {
      const isNS = side === 'north' || side === 'south';
      const span = isNS ? w : d;
      const offsetCoord = side === 'north' ? -d / 2 + wallT / 2 : side === 'south' ? d / 2 - wallT / 2 : side === 'west' ? -w / 2 + wallT / 2 : w / 2 - wallT / 2;

      if (side !== doorSide) {
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(isNS ? span : wallT, lobbyH, isNS ? wallT : span),
          wallMat
        );
        mesh.position.set(isNS ? 0 : offsetCoord, lobbyH / 2, isNS ? offsetCoord : 0);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        bGroup.add(mesh);

        // Exterior window strip
        const win = new THREE.Mesh(
          new THREE.BoxGeometry(isNS ? span * 0.72 : wallT + 0.08, 1.5, isNS ? wallT + 0.08 : span * 0.72),
          glassMat
        );
        win.position.set(isNS ? 0 : offsetCoord, lobbyH * 0.52, isNS ? offsetCoord : 0);
        bGroup.add(win);

        // Collider for solid wall
        if (isNS) {
          colliders.push({
            minX: x - w / 2 - 0.3,
            maxX: x + w / 2 + 0.3,
            minZ: z + offsetCoord - wallT / 2 - 0.3,
            maxZ: z + offsetCoord + wallT / 2 + 0.3,
            tag: 'enterable_wall',
          });
        } else {
          colliders.push({
            minX: x + offsetCoord - wallT / 2 - 0.3,
            maxX: x + offsetCoord + wallT / 2 + 0.3,
            minZ: z - d / 2 - 0.3,
            maxZ: z + d / 2 + 0.3,
            tag: 'enterable_wall',
          });
        }
      } else {
        // Doorway wall split into left & right piers + header transom
        const pierSpan = (span - doorW) / 2;
        for (const sign of [-1, 1]) {
          const pierCenter = sign * (doorW / 2 + pierSpan / 2);
          const pier = new THREE.Mesh(
            new THREE.BoxGeometry(isNS ? pierSpan : wallT, lobbyH, isNS ? wallT : pierSpan),
            wallMat
          );
          pier.position.set(isNS ? pierCenter : offsetCoord, lobbyH / 2, isNS ? offsetCoord : pierCenter);
          pier.castShadow = true;
          bGroup.add(pier);

          if (isNS) {
            colliders.push({
              minX: x + pierCenter - pierSpan / 2 - 0.25,
              maxX: x + pierCenter + pierSpan / 2 + 0.25,
              minZ: z + offsetCoord - wallT / 2 - 0.25,
              maxZ: z + offsetCoord + wallT / 2 + 0.25,
              tag: 'enterable_wall',
            });
          } else {
            colliders.push({
              minX: x + offsetCoord - wallT / 2 - 0.25,
              maxX: x + offsetCoord + wallT / 2 + 0.25,
              minZ: z + pierCenter - pierSpan / 2 - 0.25,
              maxZ: z + pierCenter + pierSpan / 2 + 0.25,
              tag: 'enterable_wall',
            });
          }
        }

        // Header lintel above open door
        const lintelH = Math.max(0.5, lobbyH - doorH);
        const lintel = new THREE.Mesh(
          new THREE.BoxGeometry(isNS ? doorW + 0.2 : wallT, lintelH, isNS ? wallT : doorW + 0.2),
          wallMat
        );
        lintel.position.set(isNS ? 0 : offsetCoord, doorH + lintelH / 2, isNS ? offsetCoord : 0);
        bGroup.add(lintel);

        // Glowing Entrance Canopy Sign above doorway
        const canopySign = new THREE.Mesh(
          new THREE.BoxGeometry(isNS ? doorW + 2.0 : 1.1, 0.7, isNS ? 1.1 : doorW + 2.0),
          signMat
        );
        const outOffset = side === 'north' ? -0.7 : side === 'south' ? 0.7 : side === 'west' ? -0.7 : 0.7;
        canopySign.position.set(isNS ? 0 : offsetCoord + outOffset, doorH + 0.45, isNS ? offsetCoord + outOffset : 0);
        bGroup.add(canopySign);
      }
    };

    buildWall('north');
    buildWall('south');
    buildWall('east');
    buildWall('west');

    // Upper tower floors above ground lobby (for Mall, Hotel/Apartment)
    if (totalH > lobbyH + 1.5) {
      const upperH = totalH - lobbyH;
      const upperBody = new THREE.Mesh(
        new THREE.BoxGeometry(w - 0.2, upperH, d - 0.2),
        wallMat
      );
      upperBody.position.y = lobbyH + upperH / 2;
      upperBody.castShadow = true;
      bGroup.add(upperBody);

      const upperWinMat = getPBRMat('bwin', 0xbae6fd, 0.2, 0.6, 0x38bdf8, 0.25);
      const floors = Math.max(1, Math.floor(upperH / 3.0));
      for (let f = 0; f < floors; f++) {
        const wy = lobbyH + 1.6 + f * 2.9;
        if (wy > totalH - 0.8) break;
        const winBand = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.08, 1.1, d * 0.78),
          upperWinMat
        );
        winBand.position.y = wy;
        bGroup.add(winBand);
      }
    }

    // Roof Cap
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.7, 0.48, d + 0.7),
      getPBRMat('roof', roofColor, 0.5, 0.3)
    );
    roof.position.y = totalH + 0.24;
    roof.castShadow = true;
    bGroup.add(roof);

    scene.add(bGroup);

    interiors.push({
      minX: x - w / 2 + wallT,
      maxX: x + w / 2 - wallT,
      minZ: z - d / 2 + wallT,
      maxZ: z + d / 2 - wallT,
      ceilingY: lobbyH,
      name,
    });

    return bGroup;
  };

  // --- 1. MINI LIFE GRAND MALL (Enterable at -20, 20; Door East onto Main Ave) ---
  const mallGroup = addEnterableBuilding(
    'Mini Life Grand Mall',
    -20,
    20,
    18,
    15,
    18,
    0x3b82f6,
    0x1e293b,
    0x38bdf8,
    0xe2e8f0,
    'east',
    5.2
  );
  // Mall Interior: Central Atrium Fountain/Planter, Boutique Counters, Cafe Seating
  const mallPlanter = new THREE.Mesh(
    new THREE.CylinderGeometry(2.1, 2.3, 0.7, 12),
    getPBRMat('mallStone', 0x64748b, 0.5, 0.2)
  );
  mallPlanter.position.set(-1, 0.35, 0);
  const mallWater = new THREE.Mesh(
    new THREE.CylinderGeometry(1.75, 1.75, 0.75, 12),
    getPBRMat('mallWater', 0x0ea5e9, 0.1, 0.2)
  );
  mallWater.position.set(-1, 0.36, 0);
  mallGroup.add(mallPlanter, mallWater);
  colliders.push({ minX: -23.1, maxX: -18.9, minZ: 17.9, maxZ: 22.1, tag: 'interior_prop' });

  for (const bz of [-5.8, 5.8]) {
    const kiosk = new THREE.Mesh(
      new THREE.BoxGeometry(6.5, 1.3, 2.2),
      getPBRMat('mallKiosk', bz < 0 ? 0xec4899 : 0xf59e0b, 0.4, 0.2)
    );
    kiosk.position.set(-3.5, 0.65, bz);
    mallGroup.add(kiosk);
    colliders.push({ minX: -26.8, maxX: -20.2, minZ: 20 + bz - 1.2, maxZ: 20 + bz + 1.2, tag: 'interior_prop' });
  }

  // --- 2. SKYLINE HOTEL & APARTEMEN (Enterable at 20, -20; Door West onto Main Ave) ---
  const hotelGroup = addEnterableBuilding(
    'Skyline Hotel & Apartemen',
    20,
    -20,
    18,
    20,
    18,
    0x0284c7,
    0x0f172a,
    0xf59e0b,
    0xf8fafc,
    'west',
    4.8
  );
  // Hotel Lobby Interior: Red Carpet, Reception Counter, Sofa Lounge, Twin Elevator Doors
  const redCarpet = new THREE.Mesh(
    new THREE.BoxGeometry(10, 0.04, 3.2),
    getPBRMat('carpet', 0xdc2626, 0.85, 0.05)
  );
  redCarpet.position.set(-2, 0.18, 0);
  const receptionDesk = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 1.25, 6.2),
    getPBRMat('deskWood', 0x78350f, 0.45, 0.15)
  );
  receptionDesk.position.set(4.5, 0.65, 0);
  const loungeSofa = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.9, 1.8),
    getPBRMat('sofa', 0x334155, 0.75, 0.05)
  );
  loungeSofa.position.set(-1.5, 0.45, 5.8);
  const elevatorFrame = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 3.4, 0.35),
    getPBRMat('elevGold', 0xd97706, 0.25, 0.75)
  );
  elevatorFrame.position.set(0, 1.75, -7.8);
  hotelGroup.add(redCarpet, receptionDesk, loungeSofa, elevatorFrame);
  colliders.push({ minX: 23.3, maxX: 25.7, minZ: -23.2, maxZ: -16.8, tag: 'interior_prop' });

  // --- 3. MINIMARKET 24 JAM (Enterable at -24, -22; Door South onto Z=-16.5) ---
  const marketGroup = addEnterableBuilding(
    'Minimarket 24 Jam',
    -24,
    -22,
    13,
    5.8,
    11,
    0xf8fafc,
    0x10b981,
    0x10b981,
    0xe2e8f0,
    'south',
    4.4
  );
  // Minimarket Interior: Grocery Aisles, Drink Cooler & Cashier Counter
  for (const sx of [-3.4, 3.4]) {
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 2.0, 4.6),
      getPBRMat('shelf', sx < 0 ? 0x3b82f6 : 0xf97316, 0.5, 0.1)
    );
    shelf.position.set(sx, 1.05, 0.2);
    marketGroup.add(shelf);
    colliders.push({ minX: -24 + sx - 0.7, maxX: -24 + sx + 0.7, minZ: -24.2, maxZ: -19.4, tag: 'interior_prop' });
  }
  const cooler = new THREE.Mesh(
    new THREE.BoxGeometry(8.5, 2.5, 1.1),
    getPBRMat('cooler', 0x38bdf8, 0.25, 0.4, 0x38bdf8, 0.2)
  );
  cooler.position.set(0, 1.3, -4.1);
  marketGroup.add(cooler);

  interactZones.push({
    id: 'zone_minimarket',
    label: 'Minimarket 24 Jam - Tekan INTERAKSI (E) Ambil Paket Barang',
    type: 'delivery_pickup',
    x: -24,
    z: -16,
    radius: 7.5,
  });

  // --- 4. BENGKEL KOTA (Enterable Drive-In Garage at -22, 56; Wide Door North) ---
  const workshopGroup = addEnterableBuilding(
    'Bengkel Kota',
    -22,
    56,
    15,
    6.5,
    12,
    0xf97316,
    0x1e293b,
    0xf59e0b,
    0x475569,
    'north',
    6.4
  );
  const toolBench = new THREE.Mesh(
    new THREE.BoxGeometry(7.5, 1.2, 1.4),
    getPBRMat('toolRed', 0xdc2626, 0.4, 0.4)
  );
  toolBench.position.set(0, 0.65, 4.5);
  workshopGroup.add(toolBench);

  interactZones.push({
    id: 'zone_workshop',
    label: 'Bengkel Kota - Tekan INTERAKSI (E) Servis Mobil / Antar Barang',
    type: 'workshop',
    x: -22,
    z: 49,
    radius: 8.0,
  });

  // --- 5. SHOWROOM KENDARAAN (Enterable at 22, 56; Door North) ---
  const showroomGroup = addEnterableBuilding(
    'Showroom Kendaraan',
    22,
    56,
    16,
    6.8,
    12,
    0x8b5cf6,
    0x0f172a,
    0xa855f7,
    0x1e293b,
    'north',
    5.6
  );
  const podium = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 3.5, 0.4, 18),
    getPBRMat('podium', 0xf8fafc, 0.25, 0.5, 0xa855f7, 0.25)
  );
  podium.position.set(0, 0.28, 0.5);
  showroomGroup.add(podium);

  interactZones.push({
    id: 'zone_car_shop',
    label: 'Showroom Kendaraan - Tekan INTERAKSI (E) Buka Toko & Spawn Mobil',
    type: 'car_shop',
    x: 22,
    z: 49,
    radius: 8.0,
  });

  // Downtown Skyscraper (Solid landmark tower at 20, 20)
  addBuilding(20, 20, 15, 22, 14, 0x6366f1, 0x0f172a);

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

  // Pasar Ikan / Fish Market near Lake (at 58, 52)
  addBuilding(58, 52, 11, 5.2, 9, 0x06b6d4, 0x0f172a, 0x38bdf8);
  interactZones.push({
    id: 'zone_fish_market',
    label: 'Pasar Ikan Segar - Tekan INTERAKSI (E) Jual Semua Ikan',
    type: 'fish_market',
    x: 58,
    z: 45,
    radius: 7.0,
  });

  // Suburban Houses (All Enterable with Cozy Interiors & Open Doorways!)
  const houseColors = [0xfef08a, 0xfda4af, 0xa7f3d0, 0xbfdbfe, 0xfed7aa];
  const houseCoords: { x: number; z: number; doorSide: 'east' | 'south' | 'north' }[] = [
    { x: -65, z: 20, doorSide: 'east' },
    { x: -65, z: 45, doorSide: 'east' },
    { x: -65, z: 70, doorSide: 'east' },
    { x: -20, z: -55, doorSide: 'south' },
    { x: 20, z: -55, doorSide: 'south' },
  ];
  houseCoords.forEach((hc, idx) => {
    const hGroup = addEnterableBuilding(
      `Rumah Warga #${idx + 1}`,
      hc.x,
      hc.z,
      10,
      4.9,
      10,
      houseColors[idx % houseColors.length],
      0x991b1b,
      0xf59e0b,
      0xf1f5f9,
      hc.doorSide,
      3.4
    );
    const bed = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 0.7, 1.6),
      getPBRMat('houseBed', 0x3b82f6, 0.7, 0.05)
    );
    bed.position.set(-2.4, 0.38, -2.5);
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 0.85, 1.4),
      woodMat
    );
    table.position.set(2.4, 0.45, -2.2);
    hGroup.add(bed, table);
  });

  // Hidden Secret Golden Monument (-95, -95)
  const monumentGroup = new THREE.Group();
  monumentGroup.position.set(-95, 0, -95);
  const ped = new THREE.Mesh(new THREE.BoxGeometry(5, 1.4, 5), getPBRMat('ped', 0x334155, 0.6, 0.3));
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

  // 9. Street Lamps along main avenues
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

  // 10. Volumetric Clouds spread over expanded sky
  const clouds = new THREE.Group();
  const cloudMat = getPBRMat('cloud', 0xffffff, 0.95, 0.0);
  for (let c = 0; c < 54; c++) {
    const cCluster = new THREE.Group();
    const cx = -780 + ((c * 197) % 1560);
    const cz = -780 + ((c * 241) % 940);
    const cy = 50 + (c % 5) * 6;
    cCluster.position.set(cx, cy, cz);

    const p1 = new THREE.Mesh(new THREE.BoxGeometry(12, 3.6, 7), cloudMat);
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(7, 4.6, 5.5), cloudMat);
    p2.position.set(2.5, 0.9, 0);
    cCluster.add(p1, p2);
    clouds.add(cCluster);
  }
  scene.add(clouds);

  const getAllActiveColliders = (): ColliderBox[] => {
    const active = chunkManager.getActiveColliders();
    if (active.length === 0) return colliders;
    return colliders.concat(active);
  };

  const getAllActiveInteriors = (): InteriorBounds[] => {
    const active = chunkManager.getActiveInteriors();
    if (active.length === 0) return interiors;
    return interiors.concat(active);
  };

  const initialSample = sampleRailAtDist(0);

  return {
    colliders,
    interiors,
    interactZones,
    trafficLights,
    railway: {
      train,
      gateArms,
      warningLights,
      isGateClosed: false,
      trainDist: 0,
      dwellTimer: 0,
      stoppedAtStationId: null,
      trainX: initialSample.x,
      trainZ: initialSample.z,
      railZ,
    },
    waterMesh,
    streetLightBulbs,
    clouds,
    chunkManager,
    getGroundHeight,
    getAllActiveColliders,
    getAllActiveInteriors,
  };
}
