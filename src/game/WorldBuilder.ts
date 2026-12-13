import * as THREE from 'three';
import { ColliderBox, ElevatorDef, InteractZone } from './types';
import {
  getPBRMat,
  createTrainSet,
  TrainInstance,
  createSuspendedMonorailSet,
  SuspendedMonorailTrainInstance,
  createFurnishedBed,
  createAmusementParkRides,
  AmusementParkAnimRefs,
  createEnterableSkyscraper,
  createRetailShopGroup,
} from './AssetBuilder';
import {
  CABLE_CAR_TOWERS,
  ChunkManager,
  GRAND_LAKE_BOUNDS,
  InteriorBounds,
  TRAIN_STATIONS,
  WATER_SURFACE_Y,
  WalkableSurface,
  createWavyWaterMaterial,
  evaluateWalkableSurfaceY,
  getCoreEastRiverBridgeHeight,
  getGrandBridgeHeight,
  getMonorailLoopLength,
  getMonorailSplinePoints,
  getProceduralRoadAndLakeMask,
  getRailBridgeY,
  getTerrainHeight,
  getWaterSurfaceAndDepth,
  getWorldGroundHeight,
  sampleCableCarAtDist,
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

export interface CableCarSystem {
  trains: SuspendedMonorailTrainInstance[];
  trainDists: number[];
  activeTrainIdx: number;
  dwellTimer: number;
  stoppedAtStationId: string | null;
  leadX: number;
  leadY: number;
  leadZ: number;
}

export interface WorldContext {
  colliders: ColliderBox[];
  interiors: InteriorBounds[];
  interactZones: InteractZone[];
  elevators: ElevatorDef[];
  trafficLights: TrafficLightGroup[];
  railway: RailwaySystem;
  cableCar: CableCarSystem;
  amusementPark: AmusementParkAnimRefs;
  waterMesh: THREE.Mesh;
  streetLightBulbs: THREE.MeshStandardMaterial[];
  clouds: THREE.Group;
  chunkManager: ChunkManager;
  getGroundHeight: (x: number, z: number, refY?: number) => number;
  getAllActiveColliders: () => ColliderBox[];
  getAllActiveInteriors: () => InteriorBounds[];
  getAllActiveInteractZones: () => InteractZone[];
  getAllActiveElevators: () => ElevatorDef[];
  getAllActiveAmusementParks: () => AmusementParkAnimRefs[];
}

/**
 * Generates the core city landmarks, enterable buildings, lakes, bridges, beach cove,
 * railway, and initializes the ChunkManager that streams terrain, outer highways,
 * countryside districts, and varied foliage as the player explores.
 */
export function buildOpenWorld(scene: THREE.Scene): WorldContext {
  const colliders: ColliderBox[] = [];
  const interiors: InteriorBounds[] = [];
  const walkables: WalkableSurface[] = [];
  const interactZones: InteractZone[] = [];
  const elevators: ElevatorDef[] = [];
  const trafficLights: TrafficLightGroup[] = [];
  const streetLightBulbs: THREE.MeshStandardMaterial[] = [];

  // 1. Initialize Chunk Streaming Manager
  const chunkManager = new ChunkManager(scene);
  chunkManager.update(0, 14);

  const getGroundHeight = (x: number, z: number, refY?: number): number => {
    let h = getWorldGroundHeight(x, z);
    const maxStepY = refY !== undefined ? refY + 1.35 : Infinity;
    for (let i = 0; i < walkables.length; i++) {
      const w = walkables[i];
      if (x >= w.minX && x <= w.maxX && z >= w.minZ && z <= w.maxZ) {
        const sy = evaluateWalkableSurfaceY(w, x, z);
        if (sy <= maxStepY && sy > h) {
          h = sy;
        }
      }
    }
    const activeWalkables = chunkManager.getActiveWalkables();
    for (let i = 0; i < activeWalkables.length; i++) {
      const w = activeWalkables[i];
      if (x >= w.minX && x <= w.maxX && z >= w.minZ && z <= w.maxZ) {
        const sy = evaluateWalkableSurfaceY(w, x, z);
        if (sy <= maxStepY && sy > h) {
          h = sy;
        }
      }
    }
    return h;
  };

  // 2. Eastern Lake Basin & Animated Wavy 3D Water (Positioned at X = 108, Z = 20)
  const sandShoreGeo = new THREE.RingGeometry(0.01, 42, 36, 10);
  sandShoreGeo.rotateX(-Math.PI / 2);
  const lakeSandPos = sandShoreGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < lakeSandPos.count; i++) {
    const lx = lakeSandPos.getX(i);
    const lz = lakeSandPos.getZ(i);
    const dl = Math.hypot(lx - 2, lz); // offset relative to water center (108 vs sand 106)
    const t = Math.max(0, Math.min(1, (36 - dl) / 10.5));
    const smooth = t * t * (3 - 2 * t);
    lakeSandPos.setY(i, 0.02 - 0.6 * smooth);
  }
  sandShoreGeo.computeVertexNormals();
  const sandMat = getPBRMat('sand', 0xe2c792, 0.85, 0.05);
  const sandShore = new THREE.Mesh(sandShoreGeo, sandMat);
  sandShore.position.set(106, 0, 20);
  sandShore.receiveShadow = true;
  scene.add(sandShore);

  // Main Lake Water (Danau Biru at X = 108, Z = 20; connects seamlessly into the Inter-City River to the East!)
  const waterMat = createWavyWaterMaterial(0x0ea5e9, 0.84);
  const lakeGeo = new THREE.RingGeometry(0.01, 36, 28, 10);
  lakeGeo.rotateX(-Math.PI / 2);
  const waterMesh = new THREE.Mesh(lakeGeo, waterMat);
  waterMesh.position.set(108, WATER_SURFACE_Y, 20);
  scene.add(waterMesh);

  // 3. Wooden Fishing Pier / Dock at Danau Biru (78, 22) & Inter-City River Dock (132, -26)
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

  // Scenic Wooden Riverfront Fishing & Boat Boarding Deck along the new Inter-City River (X = 132.5, Z = -26)
  const rDeck = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.32, 11.5), woodMat);
  rDeck.position.set(132.5, 0.26, -26);
  rDeck.receiveShadow = true;
  rDeck.castShadow = true;
  dockGroup.add(rDeck);
  for (const dz of [-4.8, 0, 4.8]) {
    const rp = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 1.15, 6), woodMat);
    rp.position.set(135.1, 0.45, -26 + dz);
    dockGroup.add(rp);
  }
  walkables.push({
    minX: 129.4,
    maxX: 135.6,
    minZ: -31.8,
    maxZ: -20.2,
    topY: 0.42,
  });

  scene.add(dockGroup);

  interactZones.push(
    {
      id: 'zone_fishing_dock',
      label: 'Dermaga Danau Biru - Tekan MEMANCING (F) / (E)',
      type: 'fishing',
      x: 78,
      z: 22,
      radius: 9.5,
    },
    {
      id: 'zone_river_fishing',
      label: 'Dermaga Sungai Lintas Kota - Tekan MEMANCING (F) / Naik Perahu',
      type: 'fishing',
      x: 132.5,
      z: -26,
      radius: 9.0,
    }
  );

  // 3b. GRAND CITY-SIZED LAKE (DANAU RAYA: 296m x 220m), LONG SUSPENSION BRIDGE & MARINAS
  const grandLakeGroup = new THREE.Group();
  const lakeWidth = GRAND_LAKE_BOUNDS.maxX - GRAND_LAKE_BOUNDS.minX; // 296m
  const lakeLength = GRAND_LAKE_BOUNDS.maxZ - GRAND_LAKE_BOUNDS.minZ; // 219.5m
  const lakeCenterZ = (GRAND_LAKE_BOUNDS.minZ + GRAND_LAKE_BOUNDS.maxZ) * 0.5; // 235.25

  // Animated Wavy Water Plane spanning the entire city-sized Grand Lake
  const grandWaterGeo = new THREE.PlaneGeometry(lakeWidth + 8, lakeLength + 6, 48, 36);
  grandWaterGeo.rotateX(-Math.PI / 2);
  const oceanWaterMat = createWavyWaterMaterial(0x0284c7, 0.86);
  const oceanWater = new THREE.Mesh(grandWaterGeo, oceanWaterMat);
  oceanWater.position.set(0, WATER_SURFACE_Y, lakeCenterZ);
  grandLakeGroup.add(oceanWater);

  // Subtle Shore Foam Strips along North & South sandy beaches
  const foamGeo = new THREE.PlaneGeometry(lakeWidth - 10, 2.2);
  foamGeo.rotateX(-Math.PI / 2);
  const foamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.45,
  });
  const northFoam = new THREE.Mesh(foamGeo, foamMat);
  northFoam.position.set(0, 0.048, GRAND_LAKE_BOUNDS.minZ + 1.8);
  const southFoam = new THREE.Mesh(foamGeo, foamMat);
  southFoam.position.set(0, 0.048, GRAND_LAKE_BOUNDS.maxZ - 1.8);
  grandLakeGroup.add(northFoam, southFoam);

  // Elevated Wooden Boardwalk along North Shore (split neatly left & right of the Grand Bridge at x = 0)
  const boardwalkMat = getPBRMat('boardwalk', 0xb45309, 0.75, 0.05);
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfef08a,
    emissiveIntensity: 1.2,
  });
  for (const side of [-1, 1]) {
    const bwDeck = new THREE.Mesh(new THREE.BoxGeometry(84, 0.35, 7.5), boardwalkMat);
    bwDeck.position.set(side * 50, 0.45, 112);
    bwDeck.receiveShadow = true;
    grandLakeGroup.add(bwDeck);
    for (let bx = 12; bx <= 90; bx += 6) {
      const wx = side * bx;
      const bPost = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 1.2, 6), woodMat);
      bPost.position.set(wx, 1.05, 115.5);
      grandLakeGroup.add(bPost);
      if (bx % 18 === 0) {
        const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.45, 0.35), lanternGlowMat);
        lantern.position.set(wx, 1.8, 115.5);
        grandLakeGroup.add(lantern);
      }
    }
  }

  // Helper to build wooden piers (North Fishing Pier, North Marina Pier, South Shore Marina Pier)
  const buildLakePier = (px: number, zStart: number, zEnd: number) => {
    const len = Math.abs(zEnd - zStart);
    const cz = (zStart + zEnd) * 0.5;
    const pierMesh = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.38, len), woodMat);
    pierMesh.position.set(px, 0.55, cz);
    pierMesh.castShadow = true;
    pierMesh.receiveShadow = true;
    grandLakeGroup.add(pierMesh);

    const stepCount = Math.max(3, Math.floor(len / 4.5));
    for (let i = 0; i <= stepCount; i++) {
      const pz = THREE.MathUtils.lerp(zStart + 1, zEnd - 1, i / stepCount);
      for (const ox of [-2.8, 2.8]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 1.8, 7), woodMat);
        post.position.set(px + ox, 0.3, pz);
        grandLakeGroup.add(post);
      }
    }
  };
  buildLakePier(-36, 114, 138); // North Fishing Pier
  buildLakePier(36, 114, 138);  // North JetSki & Boat Marina Pier
  buildLakePier(28, 330, 354);  // South Shore Landmass Marina Pier

  const pierBench = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.4, 0.8), woodMat);
  pierBench.position.set(-36, 0.9, 137);
  const lifeBuoy = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.14, 8, 16),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 })
  );
  lifeBuoy.position.set(-33.2, 1.2, 137);
  grandLakeGroup.add(pierBench, lifeBuoy);

  interactZones.push(
    {
      id: 'zone_beach_fishing',
      label: 'Dermaga Pancing Danau Raya - Tekan MEMANCING (F) / (E)',
      type: 'fishing',
      x: -36,
      z: 135,
      radius: 9.5,
    },
    {
      id: 'zone_marina_fishing',
      label: 'Dermaga Marina Danau Raya - Naik Perahu/JetSki atau Mancing',
      type: 'fishing',
      x: 36,
      z: 135,
      radius: 9.5,
    }
  );

  // Tropical Palm Trees & Umbrellas along North & South Lake Shores (clear of Bridge X = 0!)
  const palmTrunkGeo = new THREE.CylinderGeometry(0.26, 0.42, 5.5, 6);
  const palmTrunkMat = getPBRMat('palmTrunk', 0x78350f, 0.9, 0.05);
  const palmFrondMat = getPBRMat('palmFrond', 0x16a34a, 0.7, 0.05);
  const palmPositions = [
    { x: -62, z: 121 }, { x: -46, z: 122 }, { x: -20, z: 121 },
    { x: 20, z: 121 }, { x: 48, z: 122 }, { x: 68, z: 121 },
    { x: -58, z: 352 }, { x: -24, z: 352 }, { x: 44, z: 352 }, { x: 72, z: 352 },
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
    grandLakeGroup.add(palm);
    colliders.push({
      minX: pos.x - 0.6,
      maxX: pos.x + 0.6,
      minZ: pos.z - 0.6,
      maxZ: pos.z + 0.6,
      tag: 'palm_tree',
    });
  });

  const beachWhiteMat = getPBRMat('beachWhite', 0xf8fafc, 0.4, 0.05);
  const umbrellaColors = [0xef4444, 0x0284c7, 0xf59e0b, 0x10b981];
  for (const [uIdx, up] of [
    { x: -52, z: 123 }, { x: -26, z: 123 }, { x: 26, z: 123 }, { x: 54, z: 123 },
  ].entries()) {
    const umb = new THREE.Group();
    umb.position.set(up.x, 0.05, up.z);
    const uPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 6), beachWhiteMat);
    uPole.position.y = 1.4;
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(2.1, 1.2, 8),
      getPBRMat(`umb_${uIdx}`, umbrellaColors[uIdx % umbrellaColors.length], 0.6, 0.1)
    );
    canopy.position.y = 2.7;
    canopy.castShadow = true;
    const lounger = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 2.1), beachWhiteMat);
    lounger.position.set(0.8, 0.15, 0.2);
    umb.add(uPole, canopy, lounger);
    grandLakeGroup.add(umb);
  }

  // -----------------------------------------------------------------------
  // 3c. GRAND LONG SUSPENSION BRIDGE (JEMBATAN PANJANG DANAU RAYA: Z = 105 -> 365)
  // -----------------------------------------------------------------------
  const bridgeGroup = new THREE.Group();
  const gbAsphaltMat = getPBRMat('gbAsphalt', 0x1e293b, 0.84, 0.08);
  const gbSidewalkMat = getPBRMat('gbSidewalk', 0x94a3b8, 0.78, 0.08);
  const gbTowerMat = getPBRMat('gbTowerRed', 0xdc2626, 0.35, 0.55);
  const gbCableMat = getPBRMat('gbCableSteel', 0xe2e8f0, 0.28, 0.8);
  const gbConcMat = getPBRMat('gbConcrete', 0x64748b, 0.85, 0.08);
  const gbYellowMat = getPBRMat('gbYellow', 0xfacc15, 0.5, 0.05);
  const gbLampMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfef08a,
    emissiveIntensity: 0.4,
  });
  streetLightBulbs.push(gbLampMat);

  // Build watertight sloped 3D deck ribbon matching getGrandBridgeHeight(0, z)
  const buildBridgeRibbon = (width: number, thickness: number, yOff: number, xOff: number, mat: THREE.Material) => {
    const segs = 40;
    const positions: number[] = [];
    const normals: number[] = [];
    const pushQuad = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number,
      dx: number, dy: number, dz: number,
      nx: number, ny: number, nz: number
    ) => {
      positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
      for (let k = 0; k < 6; k++) normals.push(nx, ny, nz);
    };
    const hw = width * 0.5;
    for (let i = 0; i < segs; i++) {
      const z0 = 105 + (260 * i) / segs;
      const z1 = 105 + (260 * (i + 1)) / segs;
      const y0 = getGrandBridgeHeight(0, z0) + yOff;
      const y1 = getGrandBridgeHeight(0, z1) + yOff;
      const xl = xOff - hw;
      const xr = xOff + hw;
      // Top face
      pushQuad(xl, y0, z0, xl, y1, z1, xr, y1, z1, xr, y0, z0, 0, 1, 0);
      if (thickness > 0.01) {
        // Left & right side faces + underside
        pushQuad(xl, y0 - thickness, z0, xl, y1 - thickness, z1, xl, y1, z1, xl, y0, z0, -1, 0, 0);
        pushQuad(xr, y0, z0, xr, y1, z1, xr, y1 - thickness, z1, xr, y0 - thickness, z0, 1, 0, 0);
        pushQuad(xr, y0 - thickness, z0, xr, y1 - thickness, z1, xl, y1 - thickness, z1, xl, y0 - thickness, z0, 0, -1, 0);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = thickness > 0.2;
    bridgeGroup.add(mesh);
  };

  // Main structural concrete girder + asphalt deck + raised sidewalks + guardrails
  buildBridgeRibbon(14.0, 0.75, -0.02, 0, gbConcMat);
  buildBridgeRibbon(11.4, 0, 0.01, 0, gbAsphaltMat);
  buildBridgeRibbon(1.2, 0.2, 0.14, -6.3, gbSidewalkMat);
  buildBridgeRibbon(1.2, 0.2, 0.14, 6.3, gbSidewalkMat);
  buildBridgeRibbon(0.26, 0.22, 1.05, -6.82, gbTowerMat);
  buildBridgeRibbon(0.26, 0.22, 1.05, 6.82, gbTowerMat);

  // Dashed yellow centerline & guardrail posts + streetlamps
  for (let z = 112; z <= 358; z += 10) {
    const y = getGrandBridgeHeight(0, z);
    const yNext = getGrandBridgeHeight(0, z + 4.5);
    const pitch = -Math.atan2(yNext - y, 4.5);
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 4.2), gbYellowMat);
    dash.rotation.order = 'YXZ';
    dash.rotation.x = -Math.PI / 2 + pitch;
    dash.position.set(0, (y + yNext) * 0.5 + 0.03, z + 2.1);
    bridgeGroup.add(dash);

    for (const sx of [-6.82, 6.82]) {
      const rPost = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.05, 0.22), gbTowerMat);
      rPost.position.set(sx, y + 0.52, z);
      bridgeGroup.add(rPost);
    }

    if (z % 20 === 12) {
      for (const sx of [-6.5, 6.5]) {
        const lPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 4.2, 6), gbConcMat);
        lPole.position.set(sx, y + 2.1, z);
        const lBulb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.35), gbLampMat);
        lBulb.position.set(sx > 0 ? sx - 0.35 : sx + 0.35, y + 4.2, z);
        bridgeGroup.add(lPole, lBulb);
      }
    }
  }

  // Concrete Bridge Support Piers (open wide center channel for Jet Skis & Boats underneath!)
  for (const pz of [148, 185, 235, 285, 322]) {
    const deckY = getGrandBridgeHeight(0, pz);
    const pierH = deckY + 1.4;
    for (const sx of [-6.4, 6.4]) {
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, pierH, 8), gbConcMat);
      pier.position.set(sx, deckY - pierH * 0.5 - 0.25, pz);
      pier.castShadow = true;
      bridgeGroup.add(pier);
      colliders.push({
        minX: sx - 0.95,
        maxX: sx + 0.95,
        minZ: pz - 0.95,
        maxZ: pz + 0.95,
        tag: 'grand_bridge_pier',
      });
    }
  }

  // Twin Majestic Suspension Bridge Towers at Z = 185 and Z = 285
  for (const tz of [185, 285]) {
    for (const sx of [-6.7, 6.7]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.35, 28.5, 1.65), gbTowerMat);
      leg.position.set(sx, 13.5, tz);
      leg.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 1.9), gbCableMat);
      cap.position.set(sx, 28.0, tz);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.2 })
      );
      beacon.position.set(sx, 28.65, tz);
      bridgeGroup.add(leg, cap, beacon);
    }
    // Upper & Middle Portal Cross-Beams
    for (const cy of [15.5, 21.5, 26.8]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(14.2, 1.1, 1.15), gbTowerMat);
      beam.position.set(0, cy, tz);
      beam.castShadow = true;
      bridgeGroup.add(beam);
    }
  }

  // Parabolic Main Suspension Cables + Vertical Suspender Rods on both sides
  for (const sx of [-6.7, 6.7]) {
    const cablePts = [
      new THREE.Vector3(sx, 4.2, 126),
      new THREE.Vector3(sx, 14.5, 156),
      new THREE.Vector3(sx, 27.9, 185),
      new THREE.Vector3(sx, 15.8, 210),
      new THREE.Vector3(sx, 11.4, 235),
      new THREE.Vector3(sx, 15.8, 260),
      new THREE.Vector3(sx, 27.9, 285),
      new THREE.Vector3(sx, 14.5, 314),
      new THREE.Vector3(sx, 4.2, 344),
    ];
    const curve = new THREE.CatmullRomCurve3(cablePts);
    const cableGeo = new THREE.TubeGeometry(curve, 48, 0.22, 6, false);
    const cableMesh = new THREE.Mesh(cableGeo, gbCableMat);
    bridgeGroup.add(cableMesh);

    for (let i = 1; i < 24; i++) {
      const u = i / 24;
      const cp = curve.getPoint(u);
      const dy = getGrandBridgeHeight(0, cp.z);
      const rodH = cp.y - dy;
      if (rodH > 1.2) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, rodH, 5), gbCableMat);
        rod.position.set(sx, dy + rodH * 0.5, cp.z);
        bridgeGroup.add(rod);
      }
    }
  }

  grandLakeGroup.add(bridgeGroup);
  scene.add(grandLakeGroup);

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

    // Side concrete walls (hollow inside: clear 12m roadway from -6.0 to +6.0!)
    const mountainMat = getPBRMat('tunnelMountain', 0x274e31, 0.85, 0.05);
    for (const sx of [-7.5, 7.5]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 7.2, 24), tunnelConcreteMat);
      wall.position.set(sx, 3.6, -12);
      wall.castShadow = true;
      tGroup.add(wall);

      // Flanking grassy mountain hills placed strictly OUTSIDE the outer concrete wall (|x| >= 9.0)
      const hillX = sx > 0 ? 19.2 : -19.2;
      const hill = new THREE.Mesh(new THREE.ConeGeometry(10.0, 15.5, 8), mountainMat);
      hill.position.set(hillX, 7.6, -12);
      tGroup.add(hill);
    }

    // Tunnel roof slab above roadway (y = 6.4 to 8.4)
    const roof = new THREE.Mesh(new THREE.BoxGeometry(18, 2.0, 24), tunnelConcreteMat);
    roof.position.set(0, 7.4, -12);
    roof.castShadow = true;
    tGroup.add(roof);

    // Grassy mountain ridge cap resting cleanly ON TOP of the concrete roof (base at y = 8.1, never inside bore)
    const ridgeCap = new THREE.Mesh(new THREE.ConeGeometry(12.2, 8.8, 8), mountainMat);
    ridgeCap.position.set(0, 12.5, -12);
    ridgeCap.scale.set(1.25, 1.0, 1.05);
    tGroup.add(ridgeCap);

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

  // 5. Elevated 3D Arch Flyover Bridge over Railway at X = 0 (Z = -92.5 to -47.5, straight with North Tunnel!)
  const railOverpassGroup = new THREE.Group();
  const railGuardMat = getPBRMat('bridgeRail', 0xf59e0b, 0.4, 0.6);

  const deckTopY = 5.25; // Deck box center = 4.95, underside = 4.65 (> train roof 3.88m!)
  const rampDropY = deckTopY - 0.16; // 5.09m rise across 15m horizontal run
  const rampRunZ = 15.0;
  const rampLen = Math.hypot(rampRunZ, rampDropY) + 0.35;
  const rampAngle = Math.atan2(rampDropY, rampRunZ);
  const rampCenterY = 0.16 + rampDropY * 0.5 - 0.25;

  const northRamp = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, rampLen), roadMat);
  northRamp.position.set(0, rampCenterY, -85.0);
  northRamp.rotation.x = -rampAngle;
  northRamp.receiveShadow = true;
  railOverpassGroup.add(northRamp);

  const centerDeck = new THREE.Mesh(new THREE.BoxGeometry(12, 0.6, 15.6), roadMat);
  centerDeck.position.set(0, deckTopY - 0.3, -70);
  centerDeck.castShadow = true;
  centerDeck.receiveShadow = true;
  railOverpassGroup.add(centerDeck);

  const southRamp = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, rampLen), roadMat);
  southRamp.position.set(0, rampCenterY, -55.0);
  southRamp.rotation.x = rampAngle;
  southRamp.receiveShadow = true;
  railOverpassGroup.add(southRamp);

  // Sturdy concrete bridge piers flanking the railway tracks (Z = -77.5 & -62.5 — 100% clear of train!)
  const pierGeo = new THREE.BoxGeometry(1.35, deckTopY - 0.5, 1.35);
  for (const px of [-5.6, 5.6]) {
    for (const pz of [-77.5, -62.5]) {
      const pier = new THREE.Mesh(pierGeo, gbConcMat);
      pier.position.set(px, (deckTopY - 0.5) * 0.5, pz);
      pier.castShadow = true;
      railOverpassGroup.add(pier);
    }
  }

  for (const sideX of [-6.4, 6.4]) {
    const northRail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.15, rampLen), railGuardMat);
    northRail.position.set(sideX, rampCenterY + 0.72, -85.0);
    northRail.rotation.x = -rampAngle;

    const centerRail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.15, 15.6), railGuardMat);
    centerRail.position.set(sideX, deckTopY - 0.3 + 0.72, -70);

    const southRail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.15, rampLen), railGuardMat);
    southRail.position.set(sideX, rampCenterY + 0.72, -55.0);
    southRail.rotation.x = rampAngle;

    railOverpassGroup.add(northRail, centerRail, southRail);

    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(7.8, 0.35, 10, 24, Math.PI),
      railGuardMat
    );
    arch.rotation.y = Math.PI / 2;
    arch.position.set(sideX, deckTopY, -70);
    railOverpassGroup.add(arch);

    colliders.push({
      minX: sideX - 0.5,
      maxX: sideX + 0.5,
      minZ: -92.5,
      maxZ: -47.5,
      minY: 0,
      maxY: deckTopY + 1.5,
      tag: 'bridge_rail',
    });
  }

  scene.add(railOverpassGroup);

  // 5b. High Boat-Clearance River Bridge on Core East Connector (Z = -105, X = 110..161.5, Deck Y = 4.64m!)
  const eastRiverBridgeGroup = new THREE.Group();
  const buildEastRiverRibbon = (widthZ: number, thickness: number, yOff: number, zOff: number, mat: THREE.Material) => {
    const segs = 18;
    const positions: number[] = [];
    const normals: number[] = [];
    const pushQuad = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number,
      dx: number, dy: number, dz: number,
      nx: number, ny: number, nz: number
    ) => {
      positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
      for (let k = 0; k < 6; k++) normals.push(nx, ny, nz);
    };
    const hw = widthZ * 0.5;
    for (let i = 0; i < segs; i++) {
      const x0 = 110 + (51.5 * i) / segs;
      const x1 = 110 + (51.5 * (i + 1)) / segs;
      const y0 = getCoreEastRiverBridgeHeight(x0, -105) + yOff;
      const y1 = getCoreEastRiverBridgeHeight(x1, -105) + yOff;
      const zn = -105 + zOff - hw;
      const zs = -105 + zOff + hw;
      pushQuad(x0, y0, zn, x0, y0, zs, x1, y1, zs, x1, y1, zn, 0, 1, 0);
      if (thickness > 0.01) {
        pushQuad(x0, y0 - thickness, zn, x1, y1 - thickness, zn, x1, y1, zn, x0, y0, zn, 0, 0, -1);
        pushQuad(x0, y0, zs, x1, y1, zs, x1, y1 - thickness, zs, x0, y0 - thickness, zs, 0, 0, 1);
        pushQuad(x1, y1 - thickness, zn, x1, y1 - thickness, zs, x0, y0 - thickness, zs, x0, y0 - thickness, zn, 0, -1, 0);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    eastRiverBridgeGroup.add(mesh);
  };
  buildEastRiverRibbon(13.8, 0.48, -0.02, 0, gbConcMat);
  buildEastRiverRibbon(11.4, 0, 0.02, 0, roadMat);
  buildEastRiverRibbon(0.32, 0.92, 0.95, -6.55, railGuardMat);
  buildEastRiverRibbon(0.32, 0.92, 0.95, 6.55, railGuardMat);

  // Bank support piers safely outside the navigable river channel (X = 131 & X = 160 -> >26m open boat channel!)
  for (const px of [131.5, 160.0]) {
    for (const pz of [-110.5, -99.5]) {
      const ePier = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.85, 5.2, 8), gbConcMat);
      ePier.position.set(px, 2.0, pz);
      eastRiverBridgeGroup.add(ePier);
    }
  }
  // Elevated guardrails (minY = 3.2m so boats passing underneath NEVER collide!)
  for (const sideZ of [-111.55, -98.45]) {
    colliders.push({
      minX: 112,
      maxX: 161,
      minZ: sideZ - 0.35,
      maxZ: sideZ + 0.35,
      minY: 3.2,
      maxY: 6.2,
      tag: 'bridge_rail',
    });
  }
  scene.add(eastRiverBridgeGroup);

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

  // 7. Core City Railway Track (with Elevated Steel Bridge over Inter-City River at X = 146!) & Crossing Gates
  const railZ = -70;
  const railGroup = new THREE.Group();
  const gravelMat = getPBRMat('gravel', 0x475569, 0.95, 0.05);
  const railSteelMat = getPBRMat('railSteel', 0xcbd5e1, 0.3, 0.85);

  // Flat western & central straightaway (-172 to +120, length = 292, center = -26)
  const gravelBed = new THREE.Mesh(new THREE.BoxGeometry(292, 0.18, 4.4), gravelMat);
  gravelBed.position.set(-26, 0.09, railZ);
  railGroup.add(gravelBed);

  const railBar1 = new THREE.Mesh(new THREE.BoxGeometry(292, 0.14, 0.14), railSteelMat);
  railBar1.position.set(-26, 0.24, railZ - 0.9);
  const railBar2 = railBar1.clone();
  railBar2.position.z = railZ + 0.9;
  railGroup.add(railBar1, railBar2);

  // Wooden sleepers along flat straightaway (-170 to +118)
  const sleeperGeo = new THREE.BoxGeometry(0.45, 0.12, 2.8);
  const sleeperMesh = new THREE.InstancedMesh(sleeperGeo, woodMat, 116);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 116; i++) {
    dummy.position.set(-170 + i * 2.5, 0.17, railZ);
    dummy.updateMatrix();
    sleeperMesh.setMatrixAt(i, dummy.matrix);
  }
  sleeperMesh.instanceMatrix.needsUpdate = true;
  sleeperMesh.computeBoundingSphere();
  railGroup.add(sleeperMesh);

  // Elevated Steel Railway Bridge across Inter-City River (X = 120..172, deck ~4.35m for boats underneath!)
  const rBridgeSegs = 16;
  for (let i = 0; i < rBridgeSegs; i++) {
    const x0 = 120 + (52 * i) / rBridgeSegs;
    const x1 = 120 + (52 * (i + 1)) / rBridgeSegs;
    const xm = (x0 + x1) * 0.5;
    const y0 = getRailBridgeY(x0, railZ);
    const y1 = getRailBridgeY(x1, railZ);
    const ym = (y0 + y1) * 0.5;
    const len = Math.hypot(x1 - x0, y1 - y0) + 0.22;
    const tiltZ = Math.atan2(y1 - y0, x1 - x0);

    const rbGrp = new THREE.Group();
    rbGrp.position.set(xm, ym, railZ);
    rbGrp.rotation.z = tiltZ;

    const rDeckSlab = new THREE.Mesh(new THREE.BoxGeometry(len, ym > 0.25 ? 0.44 : 0.18, 4.4), ym > 0.25 ? gbConcMat : gravelMat);
    rDeckSlab.position.y = ym > 0.25 ? -0.1 : 0.09;
    const rLeft = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.14), railSteelMat);
    rLeft.position.set(0, 0.24, -0.9);
    const rRight = rLeft.clone();
    rRight.position.z = 0.9;
    rbGrp.add(rDeckSlab, rLeft, rRight);
    railGroup.add(rbGrp);
  }
  // Bank piers for the Railway River Bridge (cleanly outside the center river boat channel!)
  for (const rpx of [131.5, 160.5]) {
    const rPier = new THREE.Mesh(new THREE.BoxGeometry(1.3, 4.8, 4.2), gbConcMat);
    rPier.position.set(rpx, 1.9, railZ);
    railGroup.add(rPier);
  }
  scene.add(railGroup);

  const gateArms: THREE.Group[] = [];
  const warningLights: THREE.MeshStandardMaterial[] = [];
  const gateBarMat = getPBRMat('gateRed', 0xef4444, 0.4, 0.2);
  const signalBackMat = getPBRMat('sigBack', 0x0f172a, 0.7, 0.3);

  // Railway level crossing gates at X = -40 and X = 40 (X = 0 uses the elevated arch flyover!)
  [-40, 40].forEach((roadX) => {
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
  const stationStepMat = getPBRMat('stStep', 0x94a3b8, 0.8, 0.06);
  const stationRoofMat = getPBRMat('stRoof', 0x1d4ed8, 0.45, 0.25);
  const stationTrimMat = getPBRMat('stTrim', 0xf59e0b, 0.3, 0.2, 0xf59e0b, 0.6);

  const addRotatedStationCollider = (
    stX: number,
    stZ: number,
    rotY: number,
    lx: number,
    lz: number,
    hw: number,
    hd: number,
    tag: string
  ) => {
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const corners = [
      [lx - hw, lz - hd],
      [lx + hw, lz - hd],
      [lx - hw, lz + hd],
      [lx + hw, lz + hd],
    ];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [cx, cz] of corners) {
      const wx = stX + cx * cos + cz * sin;
      const wz = stZ - cx * sin + cz * cos;
      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      if (wz < minZ) minZ = wz;
      if (wz > maxZ) maxZ = wz;
    }
    colliders.push({ minX, maxX, minZ, maxZ, tag });
  };

  TRAIN_STATIONS.forEach((st) => {
    const stGroup = new THREE.Group();
    stGroup.position.set(st.x, 0, st.z);
    stGroup.rotation.y = st.rotY;

    const platform = new THREE.Mesh(new THREE.BoxGeometry(22, 0.55, 6.2), stationPlatMat);
    platform.position.set(0, 0.275, 0);
    platform.receiveShadow = true;
    platform.castShadow = true;

    // Access stairs along the back city-facing side of platform
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(20, 0.2, 0.9), stationStepMat);
    step1.position.set(0, 0.1, -4.45);
    step1.receiveShadow = true;
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(20, 0.38, 0.9), stationStepMat);
    step2.position.set(0, 0.19, -3.55);
    step2.receiveShadow = true;

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(18, 0.35, 5.2), stationRoofMat);
    canopy.position.set(0, 4.4, -0.3);
    canopy.castShadow = true;

    const signBar = new THREE.Mesh(new THREE.BoxGeometry(10, 0.7, 0.35), stationTrimMat);
    signBar.position.set(0, 4.45, 2.2);

    const kiosk = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 2.4), getPBRMat('stKiosk', 0x334155, 0.6, 0.2));
    kiosk.position.set(-5.5, 1.85, -1.4);
    kiosk.castShadow = true;
    addRotatedStationCollider(st.x, st.z, st.rotY, -5.5, -1.4, 2.2, 1.3, 'station_kiosk');

    for (const px of [-7.5, 0, 7.5]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 4.0, 8), poleMat);
      pillar.position.set(px, 2.55, -1.8);
      stGroup.add(pillar);
      addRotatedStationCollider(st.x, st.z, st.rotY, px, -1.8, 0.32, 0.32, 'station_pillar');
    }

    for (const bx of [1.5, 6.0]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.48, 0.9), woodMat);
      bench.position.set(bx, 0.79, -1.2);
      stGroup.add(bench);
      addRotatedStationCollider(st.x, st.z, st.rotY, bx, -1.2, 1.35, 0.52, 'station_bench');
    }

    stGroup.add(platform, step1, step2, canopy, signBar, kiosk);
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

  // 8. Core City Buildings (Architectural Towers, Balconies, Framed Windows, Enterable Landmarks & Houses)
  const archFrameMat = getPBRMat('archFrame', 0xf8fafc, 0.45, 0.12);
  const archDarkGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c192c,
    roughness: 0.06,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
  const archBalconyGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x93c5fd,
    roughness: 0.05,
    metalness: 0.1,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.45,
  });
  const archFenceMat = getPBRMat('archFence', 0x1e293b, 0.5, 0.45);
  const archLeafMat = getPBRMat('archYardLeaf', 0x16a34a, 0.8, 0.04);
  const archFlowerMat = getPBRMat('archYardFlower', 0xf43f5e, 0.65, 0.05);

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
      getPBRMat('bldg', color, 0.65, 0.12)
    );
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    bGroup.add(body);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.55, d + 0.35), poleMat);
    plinth.position.y = 0.275;
    bGroup.add(plinth);

    // Individual framed glass windows + balconies on tall buildings, or pitched tiled roof on low shops
    const floors = Math.max(1, Math.floor(h / 3.3));
    const cols = Math.max(2, Math.floor((w - 1.6) / 3.1));
    for (let f = 0; f < floors; f++) {
      const wy = 2.0 + f * 3.2;
      if (wy > h - 1.0) break;
      for (let c = 0; c < cols; c++) {
        const wx = -((cols - 1) * 2.8) / 2 + c * 2.8;
        for (const zSign of [-1, 1]) {
          const wf = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.65, 0.14), archFrameMat);
          wf.position.set(wx, wy, zSign * (d / 2 + 0.02));
          const wg = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.38, 0.18), archDarkGlassMat);
          wg.position.set(wx, wy, zSign * (d / 2 + 0.04));
          bGroup.add(wf, wg);
        }
      }
      if (h > 10 && f > 0) {
        const balcSlab = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.2, 1.4), archFrameMat);
        balcSlab.position.set(0, wy - 0.95, d / 2 + 0.65);
        const balcGlass = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.95, 0.08), archBalconyGlassMat);
        balcGlass.position.set(0, wy - 0.38, d / 2 + 1.3);
        const balcRail = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.08, 0.12), poleMat);
        balcRail.position.set(0, wy + 0.12, d / 2 + 1.3);
        bGroup.add(balcSlab, balcGlass, balcRail);
      }
    }

    // Side windows
    const sideCols = Math.max(2, Math.floor((d - 1.6) / 3.1));
    for (let f = 0; f < floors; f++) {
      const wy = 2.0 + f * 3.2;
      if (wy > h - 1.0) break;
      for (let c = 0; c < sideCols; c++) {
        const wz = -((sideCols - 1) * 2.8) / 2 + c * 2.8;
        for (const xSign of [-1, 1]) {
          const sf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.65, 1.9), archFrameMat);
          sf.position.set(xSign * (w / 2 + 0.02), wy, wz);
          const sg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.38, 1.6), archDarkGlassMat);
          sg.position.set(xSign * (w / 2 + 0.04), wy, wz);
          bGroup.add(sf, sg);
        }
      }
    }

    // Entrance canopy + framed glass door on south facade
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.22, 2.0), getPBRMat('roof', roofColor, 0.5, 0.3));
    canopy.position.set(0, 3.2, d / 2 + 0.95);
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.7, 0.2), archFrameMat);
    doorFrame.position.set(0, 1.4, d / 2 + 0.04);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.45, 0.24), archDarkGlassMat);
    doorGlass.position.set(0, 1.38, d / 2 + 0.06);
    bGroup.add(canopy, doorFrame, doorGlass);

    if (h < 8) {
      // Pitched tiled roof on smaller market/shop buildings
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2 - 0.8, 0);
      shape.lineTo(0, 2.4);
      shape.lineTo(w / 2 + 0.8, 0);
      shape.closePath();
      const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: d + 1.4, bevelEnabled: false });
      roofGeo.translate(0, 0, -(d + 1.4) / 2);
      const pitched = new THREE.Mesh(roofGeo, getPBRMat('shopTileRoof', roofColor, 0.55, 0.2));
      pitched.position.y = h;
      pitched.castShadow = true;
      bGroup.add(pitched);
    } else {
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.6, 0.55, d + 0.6),
        getPBRMat('roof', roofColor, 0.5, 0.3)
      );
      roof.position.y = h + 0.28;
      roof.castShadow = true;
      const penthouse = new THREE.Mesh(new THREE.BoxGeometry(w * 0.45, 2.2, d * 0.45), poleMat);
      penthouse.position.y = h + 1.4;
      bGroup.add(roof, penthouse);
    }

    if (labelColor !== undefined) {
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.72, 0.85, 0.35),
        getPBRMat('sign', labelColor, 0.3, 0.2, labelColor, 0.6)
      );
      sign.position.set(0, Math.min(h - 0.6, 3.85), d / 2 + 0.22);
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
   * Builds a hollow, walkable 3D landmark building with raised tiled interior floor,
   * entrance portico & framed doorway, framed windows, and upper glass balconies (if tall).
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
    const floorTopY = 0.18;

    const wallMat = getPBRMat('enterWall', wallColor, 0.65, 0.12);
    const innerWallMat = getPBRMat('innerWall', 0xf1f5f9, 0.78, 0.05);
    const floorMat = getPBRMat('enterFloor', floorColor, 0.35, 0.12);
    const ceilingLampMat = getPBRMat('ceilLamp', 0xfef9c3, 0.2, 0.1, 0xfef08a, 1.3);
    const signMat = getPBRMat('enterSign', accentColor, 0.3, 0.2, accentColor, 0.75);

    // Raised Polished Interior Floor (top surface at +0.18m, registered in walkables)
    const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, 0.24, d - 0.2), floorMat);
    floorMesh.position.y = floorTopY - 0.12;
    floorMesh.receiveShadow = true;
    bGroup.add(floorMesh);

    walkables.push({
      minX: x - w / 2 - 0.8,
      maxX: x + w / 2 + 0.8,
      minZ: z - d / 2 - 0.8,
      maxZ: z + d / 2 + 0.8,
      topY: floorTopY,
    });

    // Lobby Ceiling Slab + Warm Ceiling Light Panels
    const ceilSlab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.35, d), innerWallMat);
    ceilSlab.position.y = lobbyH;
    bGroup.add(ceilSlab);

    for (const lx of [-w * 0.22, w * 0.22]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, d * 0.45), ceilingLampMat);
      panel.position.set(lx, lobbyH - 0.2, 0);
      bGroup.add(panel);
    }

    // Helper to build a solid wall with framed windows or split doorway wall with portico
    const buildWall = (side: 'north' | 'south' | 'east' | 'west') => {
      const isNS = side === 'north' || side === 'south';
      const span = isNS ? w : d;
      const offsetCoord =
        side === 'north'
          ? -d / 2 + wallT / 2
          : side === 'south'
            ? d / 2 - wallT / 2
            : side === 'west'
              ? -w / 2 + wallT / 2
              : w / 2 - wallT / 2;
      const outDir = side === 'north' || side === 'west' ? -1 : 1;

      if (side !== doorSide) {
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(isNS ? span : wallT, lobbyH, isNS ? wallT : span),
          wallMat
        );
        mesh.position.set(isNS ? 0 : offsetCoord, lobbyH / 2, isNS ? offsetCoord : 0);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        bGroup.add(mesh);

        // Individual Framed Glass Windows along wall
        const winCount = Math.max(2, Math.floor((span - 2.4) / 4.2));
        for (let wi = 0; wi < winCount; wi++) {
          const wPos = -((winCount - 1) * 3.8) / 2 + wi * 3.8;
          const wf = new THREE.Mesh(
            new THREE.BoxGeometry(isNS ? 2.6 : wallT + 0.08, 2.2, isNS ? wallT + 0.08 : 2.6),
            archFrameMat
          );
          wf.position.set(isNS ? wPos : offsetCoord, lobbyH * 0.5, isNS ? offsetCoord : wPos);
          const wg = new THREE.Mesh(
            new THREE.BoxGeometry(isNS ? 2.2 : wallT + 0.14, 1.8, isNS ? wallT + 0.14 : 2.2),
            archDarkGlassMat
          );
          wg.position.set(isNS ? wPos : offsetCoord, lobbyH * 0.5, isNS ? offsetCoord : wPos);
          bGroup.add(wf, wg);
        }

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
        // Doorway wall split into left & right piers + storefront glass + framed doorway + canopy portico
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

          if (pierSpan > 2.4) {
            const pWinF = new THREE.Mesh(
              new THREE.BoxGeometry(isNS ? pierSpan * 0.68 : wallT + 0.08, 2.3, isNS ? wallT + 0.08 : pierSpan * 0.68),
              archFrameMat
            );
            pWinF.position.set(isNS ? pierCenter : offsetCoord, 2.4, isNS ? offsetCoord : pierCenter);
            const pWinG = new THREE.Mesh(
              new THREE.BoxGeometry(isNS ? pierSpan * 0.56 : wallT + 0.14, 1.9, isNS ? wallT + 0.14 : pierSpan * 0.56),
              archDarkGlassMat
            );
            pWinG.position.set(isNS ? pierCenter : offsetCoord, 2.4, isNS ? offsetCoord : pierCenter);
            bGroup.add(pWinF, pWinG);
          }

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

        // Door frame jambs + protruding entrance portico canopy & columns
        for (const sign of [-1, 1]) {
          const jamb = new THREE.Mesh(
            new THREE.BoxGeometry(0.18, doorH, 0.18),
            archFrameMat
          );
          jamb.position.set(
            isNS ? sign * (doorW / 2 - 0.08) : offsetCoord,
            doorH / 2 + 0.1,
            isNS ? offsetCoord : sign * (doorW / 2 - 0.08)
          );
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, doorH + 0.25, 8), archFrameMat);
          col.position.set(
            isNS ? sign * (doorW / 2 + 0.5) : offsetCoord + outDir * 1.4,
            (doorH + 0.25) / 2,
            isNS ? offsetCoord + outDir * 1.4 : sign * (doorW / 2 + 0.5)
          );
          bGroup.add(jamb, col);
        }

        // Glowing Entrance Canopy Sign above doorway
        const canopySign = new THREE.Mesh(
          new THREE.BoxGeometry(isNS ? doorW + 2.4 : 2.1, 0.65, isNS ? 2.1 : doorW + 2.4),
          signMat
        );
        canopySign.position.set(
          isNS ? 0 : offsetCoord + outDir * 0.9,
          doorH + 0.42,
          isNS ? offsetCoord + outDir * 0.9 : 0
        );
        bGroup.add(canopySign);
      }
    };

    buildWall('north');
    buildWall('south');
    buildWall('east');
    buildWall('west');

    // Upper tower floors above ground lobby with individual framed windows & glass balconies (kaca balkon)
    if (totalH > lobbyH + 1.5) {
      const upperH = totalH - lobbyH;
      const upperBody = new THREE.Mesh(
        new THREE.BoxGeometry(w - 0.2, upperH, d - 0.2),
        wallMat
      );
      upperBody.position.y = lobbyH + upperH / 2;
      upperBody.castShadow = true;
      bGroup.add(upperBody);

      const floors = Math.max(1, Math.floor(upperH / 3.2));
      const cols = Math.max(2, Math.floor((w - 2.0) / 3.2));
      for (let f = 0; f < floors; f++) {
        const wy = lobbyH + 1.7 + f * 3.1;
        if (wy > totalH - 0.9) break;
        for (let c = 0; c < cols; c++) {
          const wx = -((cols - 1) * 3.0) / 2 + c * 3.0;
          for (const zSign of [-1, 1]) {
            const wf = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.65, 0.14), archFrameMat);
            wf.position.set(wx, wy, zSign * (d / 2 - 0.04));
            const wg = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.38, 0.18), archDarkGlassMat);
            wg.position.set(wx, wy, zSign * (d / 2 - 0.02));
            bGroup.add(wf, wg);
          }
        }
        for (let c = 0; c < cols; c++) {
          const wz = -((cols - 1) * 3.0) / 2 + c * 3.0;
          for (const xSign of [-1, 1]) {
            const wf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.65, 2.0), archFrameMat);
            wf.position.set(xSign * (w / 2 - 0.04), wy, wz);
            const wg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.38, 1.7), archDarkGlassMat);
            wg.position.set(xSign * (w / 2 - 0.02), wy, wz);
            bGroup.add(wf, wg);
          }
        }

        // Glass Balcony on the doorSide facade for Hotel / Mall
        const isNS = doorSide === 'north' || doorSide === 'south';
        const dirSign = doorSide === 'north' || doorSide === 'west' ? -1 : 1;
        const bSlab = new THREE.Mesh(
          new THREE.BoxGeometry(isNS ? 6.4 : 1.5, 0.2, isNS ? 1.5 : 6.4),
          archFrameMat
        );
        bSlab.position.set(
          isNS ? 0 : dirSign * (w / 2 + 0.65),
          wy - 0.95,
          isNS ? dirSign * (d / 2 + 0.65) : 0
        );
        const bGlass = new THREE.Mesh(
          new THREE.BoxGeometry(isNS ? 6.3 : 0.08, 0.95, isNS ? 0.08 : 6.3),
          archBalconyGlassMat
        );
        bGlass.position.set(
          isNS ? 0 : dirSign * (w / 2 + 1.35),
          wy - 0.38,
          isNS ? dirSign * (d / 2 + 1.35) : 0
        );
        const bRail = new THREE.Mesh(
          new THREE.BoxGeometry(isNS ? 6.4 : 0.12, 0.08, isNS ? 0.12 : 6.4),
          poleMat
        );
        bRail.position.set(
          isNS ? 0 : dirSign * (w / 2 + 1.35),
          wy + 0.12,
          isNS ? dirSign * (d / 2 + 1.35) : 0
        );
        bGroup.add(bSlab, bGlass, bRail);
      }
    }

    // Roof Parapet + Rooftop Mechanical Trim
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.7, 0.5, d + 0.7),
      getPBRMat('roof', roofColor, 0.5, 0.3)
    );
    roof.position.y = totalH + 0.25;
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

  /**
   * Builds a realistic, enterable suburban home with pitched tiled roof (atap genteng),
   * raised tiled porch (teras), framed windows, open wooden door leaf, optional 2nd-floor glass
   * balcony, yard fence with open gate, and front yard ornamental tree & flower planter.
   */
  const addEnterableSuburbanHouse = (
    name: string,
    x: number,
    z: number,
    wallColor: number,
    roofColor: number,
    doorSide: 'east' | 'south',
    hasUpperBalcony: boolean
  ) => {
    const w = 10.4;
    const d = 9.6;
    const h = 4.6;
    const wallT = 0.48;
    const doorW = 3.2;
    const doorH = 3.2;
    const floorTopY = 0.18;

    const hGroup = new THREE.Group();
    hGroup.position.set(x, 0, z);
    // Build house facing local +Z ('south'), rotate +PI/2 when facing East
    const rotY = doorSide === 'east' ? Math.PI / 2 : 0;
    hGroup.rotation.y = rotY;

    const wallMat = getPBRMat('subWall', wallColor, 0.72, 0.08);
    const floorMat = getPBRMat('subFloor', 0xf8fafc, 0.35, 0.08);
    const roofMat = getPBRMat('subTileRoof', roofColor, 0.62, 0.12);
    const ridgeMat = getPBRMat('subRidge', 0x7c2d12, 0.55, 0.15);
    const ceilLampMat = getPBRMat('ceilLamp', 0xfef9c3, 0.2, 0.1, 0xfef08a, 1.3);

    const toWorldAABB = (lx: number, lz: number, hw: number, hd: number) => {
      const cos = Math.cos(rotY);
      const sin = Math.sin(rotY);
      const corners = [
        [lx - hw, lz - hd],
        [lx + hw, lz - hd],
        [lx - hw, lz + hd],
        [lx + hw, lz + hd],
      ];
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [cx, cz] of corners) {
        const wx = x + cx * cos + cz * sin;
        const wz = z - cx * sin + cz * cos;
        if (wx < minX) minX = wx;
        if (wx > maxX) maxX = wx;
        if (wz < minZ) minZ = wz;
        if (wz > maxZ) maxZ = wz;
      }
      return { minX, maxX, minZ, maxZ };
    };

    // 1. Raised Interior Tiled Floor, Front Porch Terrace, Split Ceiling & Walkable Wooden Staircase
    const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(w - 0.15, 0.24, d - 0.15), floorMat);
    floorMesh.position.set(0, floorTopY - 0.12, 0);
    floorMesh.receiveShadow = true;

    const porchMesh = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.24, 2.6), floorMat);
    porchMesh.position.set(0, floorTopY - 0.12, d / 2 + 1.25);
    porchMesh.receiveShadow = true;

    const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, 0.75), sidewalkMat);
    stepMesh.position.set(0, 0.05, d / 2 + 2.85);

    // Split ceiling leaving open stairwell on East side (localX: +2.1 .. +4.8, localZ: -2.6 .. +3.2)
    const ceilLeft = new THREE.Mesh(new THREE.BoxGeometry(w - 2.9, 0.25, d), archFrameMat);
    ceilLeft.position.set(-1.45, h, 0);
    const ceilBack = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.25, 2.4), archFrameMat);
    ceilBack.position.set(w / 2 - 1.45, h, -d / 2 + 1.2);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 1.5), ceilLampMat);
    lamp.position.set(-1.0, h - 0.15, 0);
    hGroup.add(floorMesh, porchMesh, stepMesh, ceilLeft, ceilBack, lamp);

    // Walkable Wooden Staircase (Tangga Dalam) climbing from localZ=+2.6 to localZ=-2.2!
    const floor2TopY = h + 0.14;
    for (let st = 0; st < 10; st++) {
      const t = (st + 0.5) / 10;
      const sy = floorTopY + t * (floor2TopY - floorTopY);
      const sz = 2.6 - t * 4.8;
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.22, 0.56), woodMat);
      step.position.set(3.4, sy - 0.11, sz);
      hGroup.add(step);
    }
    const stairRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 5.4), woodMat);
    stairRail.position.set(2.5, (floorTopY + floor2TopY) * 0.5 + 0.45, 0.2);
    stairRail.rotation.x = Math.atan2(floor2TopY - floorTopY, 4.8);
    hGroup.add(stairRail);

    // Register Walkable Floor 1 + Porch, Floor 2 / Loft, and Staircase Ramp
    const walkBox = toWorldAABB(0, 1.35, w / 2, d / 2 + 1.4);
    walkables.push(
      { ...walkBox, topY: floorTopY },
      { ...toWorldAABB(-1.45, 0, (w - 2.9) * 0.5, d / 2 - 0.2), topY: floor2TopY },
      { ...toWorldAABB(w / 2 - 1.45, -d / 2 + 1.35, 1.45, 1.35), topY: floor2TopY }
    );
    const stairBox = toWorldAABB(3.4, 0.2, 1.0, 2.45);
    const stairAxis: 'x' | 'z' = doorSide === 'east' ? 'x' : 'z';
    const cosS = Math.cos(rotY);
    const sinS = Math.sin(rotY);
    const sStartX = x + 3.4 * cosS + 2.6 * sinS;
    const sStartZ = z - 3.4 * sinS + 2.6 * cosS;
    const sEndX = x + 3.4 * cosS + -2.2 * sinS;
    const sEndZ = z - 3.4 * sinS + -2.2 * cosS;
    const ascAlongAxis = stairAxis === 'x' ? sEndX > sStartX : sEndZ > sStartZ;
    walkables.push({
      ...stairBox,
      topY: floor2TopY,
      rampAxis: stairAxis,
      rampStartY: ascAlongAxis ? floorTopY : floor2TopY,
      rampEndY: ascAlongAxis ? floor2TopY : floorTopY,
    });

    // Porch Canopy & Twin Terrace Pillars
    const porchCanopy = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.18, 2.5), roofMat);
    porchCanopy.position.set(0, 3.45, d / 2 + 1.2);
    porchCanopy.rotation.x = 0.14;
    hGroup.add(porchCanopy);
    for (const px of [-w * 0.34, w * 0.34]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.2, 8), archFrameMat);
      pillar.position.set(px, 1.78, d / 2 + 2.15);
      hGroup.add(pillar);
    }

    // 2. Hollow Walls + Framed Open Doorway + Swung-Open Wooden Door Leaf
    const northWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, wallT), wallMat);
    northWall.position.set(0, h / 2, -d / 2 + wallT / 2);
    northWall.castShadow = true;
    const westWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, h, d), wallMat);
    westWall.position.set(-w / 2 + wallT / 2, h / 2, 0);
    westWall.castShadow = true;
    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, h, d), wallMat);
    eastWall.position.set(w / 2 - wallT / 2, h / 2, 0);
    eastWall.castShadow = true;

    const pierSpan = (w - doorW) / 2;
    const leftPier = new THREE.Mesh(new THREE.BoxGeometry(pierSpan, h, wallT), wallMat);
    leftPier.position.set(-doorW / 2 - pierSpan / 2, h / 2, d / 2 - wallT / 2);
    const rightPier = new THREE.Mesh(new THREE.BoxGeometry(pierSpan, h, wallT), wallMat);
    rightPier.position.set(doorW / 2 + pierSpan / 2, h / 2, d / 2 - wallT / 2);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.1, h - doorH, wallT), wallMat);
    lintel.position.set(0, doorH + (h - doorH) / 2, d / 2 - wallT / 2);

    for (const jx of [-doorW / 2 + 0.06, doorW / 2 - 0.06]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.16, doorH, wallT + 0.1), woodMat);
      jamb.position.set(jx, doorH / 2 + 0.08, d / 2 - wallT / 2);
      hGroup.add(jamb);
    }
    const doorHeader = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.2, 0.18, wallT + 0.1), woodMat);
    doorHeader.position.set(0, doorH + 0.06, d / 2 - wallT / 2);
    const openDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.4, doorH - 0.15, 0.1), woodMat);
    openDoorLeaf.position.set(-doorW / 2 + 0.18, doorH / 2 + 0.08, d / 2 - wallT - 0.68);
    openDoorLeaf.rotation.y = Math.PI / 2.2;
    hGroup.add(northWall, westWall, eastWall, leftPier, rightPier, lintel, doorHeader, openDoorLeaf);

    // 3. Framed Windows (Front Left/Right + East/West Sides)
    for (const wx of [-doorW / 2 - pierSpan / 2, doorW / 2 + pierSpan / 2]) {
      const wf = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.55, 0.14), archFrameMat);
      wf.position.set(wx, 2.25, d / 2 + 0.03);
      const wg = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.28, 0.18), archDarkGlassMat);
      wg.position.set(wx, 2.25, d / 2 + 0.05);
      const ws = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 0.34), archFrameMat);
      ws.position.set(wx, 1.45, d / 2 + 0.08);
      const wm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.32, 0.22), archFrameMat);
      wm.position.set(wx, 2.25, d / 2 + 0.06);
      hGroup.add(wf, wg, ws, wm);
    }
    for (const sx of [-w / 2 - 0.02, w / 2 + 0.02]) {
      const swf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 2.2), archFrameMat);
      swf.position.set(sx, 2.3, 0);
      const swg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.22, 1.9), archDarkGlassMat);
      swg.position.set(sx, 2.3, 0);
      hGroup.add(swf, swg);
    }

    // 4. Walkable Hollow 2nd Floor / Loft Bedroom with Glass Balcony Terrace + Pitched Atap Genteng
    const upperH = hasUpperBalcony ? 3.2 : 2.85;
    const uBack = new THREE.Mesh(new THREE.BoxGeometry(w, upperH, wallT), wallMat);
    uBack.position.set(0, h + upperH / 2, -d / 2 + wallT / 2);
    const uWest = new THREE.Mesh(new THREE.BoxGeometry(wallT, upperH, d), wallMat);
    uWest.position.set(-w / 2 + wallT / 2, h + upperH / 2, 0);
    const uEast = new THREE.Mesh(new THREE.BoxGeometry(wallT, upperH, d), wallMat);
    uEast.position.set(w / 2 - wallT / 2, h + upperH / 2, 0);
    const balcGlass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.5, 1.05, 0.1), archBalconyGlassMat);
    balcGlass.position.set(0, h + 0.65, d / 2 - 0.2);
    const balcRail = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, 0.08, 0.14), poleMat);
    balcRail.position.set(0, h + 1.2, d / 2 - 0.2);
    hGroup.add(uBack, uWest, uEast, balcGlass, balcRail);

    const roofBaseY = h + upperH;
    const roofW = w;
    const roofD = d;
    const roofZOffset = 0;
    const peakH = 2.65;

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
    const roofMesh = new THREE.Mesh(roofShellGeo, roofMat);
    roofMesh.position.set(0, roofBaseY, roofZOffset);
    roofMesh.castShadow = true;

    const gableWallShape = new THREE.Shape();
    gableWallShape.moveTo(-roofW / 2, 0);
    gableWallShape.lineTo(0, peakH - 0.32);
    gableWallShape.lineTo(roofW / 2, 0);
    gableWallShape.closePath();
    const gableWallGeo = new THREE.ExtrudeGeometry(gableWallShape, { depth: roofD - 0.1, bevelEnabled: false });
    gableWallGeo.translate(0, 0, -(roofD - 0.1) / 2);
    const gableWallMesh = new THREE.Mesh(gableWallGeo, wallMat);
    gableWallMesh.position.set(0, roofBaseY, roofZOffset);

    const ridgeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.35, roofD + 1.65), ridgeMat);
    ridgeMesh.position.set(0, roofBaseY + peakH + 0.05, roofZOffset);
    hGroup.add(roofMesh, gableWallMesh, ridgeMesh);

    for (const s of [0.35, 0.65]) {
      const rx = (roofW / 2 + 0.7) * s;
      const ry = roofBaseY + peakH * (1 - s);
      for (const side of [-1, 1]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, roofD + 1.52), ridgeMat);
        rib.position.set(side * rx, ry, roofZOffset);
        hGroup.add(rib);
      }
    }

    // 5. Yard Fence (Pagar Halaman) + Open Front Gate + Front Yard Tree & Flowers
    const fenceZ = d / 2 + 3.8;
    const fenceLeftSpan = (w + 1.8 - 4.0) / 2;
    for (const side of [-1, 1]) {
      const fCenter = side * (2.0 + fenceLeftSpan / 2);
      const fw = new THREE.Mesh(new THREE.BoxGeometry(fenceLeftSpan, 0.45, 0.28), archFrameMat);
      fw.position.set(fCenter, 0.22, fenceZ);
      const fp = new THREE.Mesh(new THREE.BoxGeometry(fenceLeftSpan, 0.65, 0.1), archFenceMat);
      fp.position.set(fCenter, 0.75, fenceZ);
      const gp = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.45, 0.48), archFrameMat);
      gp.position.set(side * 2.15, 0.72, fenceZ);
      const sf = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.95, 3.8), archFrameMat);
      sf.position.set(side * (w / 2 + 0.85), 0.48, d / 2 + 1.9);
      hGroup.add(fw, fp, gp, sf);
    }

    const yardTreeX = -w * 0.36;
    const yardTreeZ = d / 2 + 2.55;
    const yTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.6, 6), woodMat);
    yTrunk.position.set(yardTreeX, 0.8, yardTreeZ);
    const yLeaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 1), archLeafMat);
    yLeaf.position.set(yardTreeX, 2.05, yardTreeZ);
    yLeaf.castShadow = true;

    const planter = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.35, 1.1), archFrameMat);
    planter.position.set(w * 0.34, 0.18, d / 2 + 2.8);
    const flowers = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 0.75), archFlowerMat);
    flowers.position.set(w * 0.34, 0.46, d / 2 + 2.8);
    hGroup.add(yTrunk, yLeaf, planter, flowers);

    // 6. Usable Detailed Interior Beds on BOTH Floor 1 & Floor 2/Loft + Table!
    const duvetPalette = [0x3b82f6, 0xec4899, 0x10b981, 0xf59e0b, 0x8b5cf6];
    const duvetColor = duvetPalette[Math.abs(Math.round(x + z)) % duvetPalette.length];
    const duvetColor2 = duvetPalette[(Math.abs(Math.round(x + z)) + 2) % duvetPalette.length];
    const bed1 = createFurnishedBed(duvetColor);
    bed1.position.set(-2.4, floorTopY, -2.5);
    const bed2 = createFurnishedBed(duvetColor2);
    bed2.position.set(-2.2, floor2TopY, -2.2);
    const table = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.85, 1.2), woodMat);
    table.position.set(-2.4, floorTopY + 0.42, 1.6);
    hGroup.add(bed1, bed2, table);

    scene.add(hGroup);

    // Register rotated wall, upper balcony, fence, and tree colliders + interior camera bounds
    const maxWallY = h + upperH;
    const northCol = toWorldAABB(0, -d / 2 + wallT / 2, w / 2 + 0.2, wallT / 2 + 0.2);
    const westCol = toWorldAABB(-w / 2 + wallT / 2, 0, wallT / 2 + 0.2, d / 2 + 0.2);
    const eastCol = toWorldAABB(w / 2 - wallT / 2, 0, wallT / 2 + 0.2, d / 2 + 0.2);
    const frontLCol = toWorldAABB(-doorW / 2 - pierSpan / 2, d / 2 - wallT / 2, pierSpan / 2 + 0.2, wallT / 2 + 0.2);
    const frontRCol = toWorldAABB(doorW / 2 + pierSpan / 2, d / 2 - wallT / 2, pierSpan / 2 + 0.2, wallT / 2 + 0.2);
    const upperFrontRailCol = toWorldAABB(0, d / 2 - wallT / 2, doorW / 2 + 0.1, wallT / 2 + 0.2);
    const fenceLCol = toWorldAABB(-2.0 - fenceLeftSpan / 2, fenceZ, fenceLeftSpan / 2, 0.25);
    const fenceRCol = toWorldAABB(2.0 + fenceLeftSpan / 2, fenceZ, fenceLeftSpan / 2, 0.25);
    const treeCol = toWorldAABB(yardTreeX, yardTreeZ, 0.42, 0.42);
    colliders.push(
      { ...northCol, minY: 0, maxY: maxWallY, tag: 'house_wall' },
      { ...westCol, minY: 0, maxY: maxWallY, tag: 'house_wall' },
      { ...eastCol, minY: 0, maxY: maxWallY, tag: 'house_wall' },
      { ...frontLCol, minY: 0, maxY: maxWallY, tag: 'house_wall' },
      { ...frontRCol, minY: 0, maxY: maxWallY, tag: 'house_wall' },
      { ...upperFrontRailCol, minY: h - 0.3, maxY: maxWallY, tag: 'house_wall' },
      { ...fenceLCol, minY: 0, maxY: 2.2, tag: 'yard_fence' },
      { ...fenceRCol, minY: 0, maxY: 2.2, tag: 'yard_fence' },
      { ...treeCol, minY: 0, maxY: 3.5, tag: 'tree' }
    );

    const cosB = Math.cos(rotY);
    const sinB = Math.sin(rotY);
    const bed1WorldX = x + -2.4 * cosB + -2.5 * sinB;
    const bed1WorldZ = z - -2.4 * sinB + -2.5 * cosB;
    const bed2WorldX = x + -2.2 * cosB + -2.2 * sinB;
    const bed2WorldZ = z - -2.2 * sinB + -2.2 * cosB;

    const innerBox = toWorldAABB(0, 0, w / 2 - wallT, d / 2 - wallT);
    interiors.push(
      { ...innerBox, floorY: 0, ceilingY: h, name: `${name} Lt.1`, bedX: bed1WorldX, bedY: floorTopY, bedZ: bed1WorldZ },
      { ...innerBox, floorY: h, ceilingY: h + upperH, name: `${name} Lt.2`, bedX: bed2WorldX, bedY: floor2TopY, bedZ: bed2WorldZ }
    );
    interactZones.push(
      {
        id: `zone_bed_${Math.round(x)}_${Math.round(z)}_f1`,
        label: `Tempat Tidur (${name} Lt.1) - Tekan (E) untuk Tidur Malam -> Pagi`,
        type: 'bed',
        x: bed1WorldX,
        y: floorTopY,
        z: bed1WorldZ,
        radius: 3.8,
      },
      {
        id: `zone_bed_${Math.round(x)}_${Math.round(z)}_f2`,
        label: `Tempat Tidur (${name} Lt.2) - Tekan (E) untuk Tidur Malam -> Pagi`,
        type: 'bed',
        x: bed2WorldX,
        y: floor2TopY,
        z: bed2WorldZ,
        radius: 3.8,
      }
    );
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
  mallPlanter.position.set(-1, 0.53, 0);
  const mallWater = new THREE.Mesh(
    new THREE.CylinderGeometry(1.75, 1.75, 0.75, 12),
    getPBRMat('mallWater', 0x0ea5e9, 0.1, 0.2)
  );
  mallWater.position.set(-1, 0.54, 0);
  mallGroup.add(mallPlanter, mallWater);
  colliders.push({ minX: -23.1, maxX: -18.9, minZ: 17.9, maxZ: 22.1, tag: 'interior_prop' });

  for (const bz of [-5.8, 5.8]) {
    const kiosk = new THREE.Mesh(
      new THREE.BoxGeometry(6.5, 1.3, 2.2),
      getPBRMat('mallKiosk', bz < 0 ? 0xec4899 : 0xf59e0b, 0.4, 0.2)
    );
    kiosk.position.set(-3.5, 0.83, bz);
    mallGroup.add(kiosk);
    colliders.push({ minX: -26.8, maxX: -20.2, minZ: 20 + bz - 1.2, maxZ: 20 + bz + 1.2, minY: 0, maxY: 2.2, tag: 'interior_prop' });
  }
  // Mall Panoramic Rooftop Deck + Working Lift (Lobby <-> Atap Mall 15m!)
  const mallGoldMat = getPBRMat('mallElevGold', 0xd97706, 0.25, 0.78);
  const mallLiftPanel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.2, 0.45), mallGoldMat);
  mallLiftPanel.position.set(-7.6, 1.78, 0);
  mallLiftPanel.rotation.y = Math.PI / 2;
  const mallRoofPent = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.4, 4.2), getPBRMat('mallRoofPent', 0x1e293b, 0.4, 0.4));
  mallRoofPent.position.set(-6.5, 17.2, 0);
  const mallRoofRailN = new THREE.Mesh(new THREE.BoxGeometry(18, 1.15, 0.14), archBalconyGlassMat);
  mallRoofRailN.position.set(0, 16.08, -8.8);
  const mallRoofRailS = mallRoofRailN.clone();
  mallRoofRailS.position.z = 8.8;
  const mallRoofRailW = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 18), archBalconyGlassMat);
  mallRoofRailW.position.set(-8.8, 16.08, 0);
  const mallRoofRailE = mallRoofRailW.clone();
  mallRoofRailE.position.x = 8.8;
  mallGroup.add(mallLiftPanel, mallRoofPent, mallRoofRailN, mallRoofRailS, mallRoofRailW, mallRoofRailE);
  walkables.push({ minX: -29, maxX: -11, minZ: 11, maxZ: 29, topY: 15.52 });
  colliders.push(
    { minX: -29.2, maxX: -10.8, minZ: 10.7, maxZ: 11.4, minY: 14.8, maxY: 17.5, tag: 'building_wall' },
    { minX: -29.2, maxX: -10.8, minZ: 28.6, maxZ: 29.3, minY: 14.8, maxY: 17.5, tag: 'building_wall' },
    { minX: -29.3, maxX: -28.6, minZ: 10.8, maxZ: 29.2, minY: 14.8, maxY: 17.5, tag: 'building_wall' },
    { minX: -11.4, maxX: -10.7, minZ: 10.8, maxZ: 29.2, minY: 14.8, maxY: 17.5, tag: 'building_wall' }
  );
  const mallElevator: ElevatorDef = {
    id: 'elev_grand_mall',
    buildingName: 'Mini Life Grand Mall',
    x: -26.5,
    z: 20,
    floors: [
      { floorNumber: 1, label: 'Lantai 1 · Atrium Mall', y: 0.18, spawnX: -25.4, spawnZ: 20 },
      { floorNumber: 2, label: 'Atap Mall (Rooftop 15m · Panorama 360°)', y: 15.52, spawnX: -22.5, spawnZ: 20, isRooftop: true },
    ],
  };
  elevators.push(mallElevator);
  interactZones.push(
    { id: 'zone_elev_mall_0', label: 'Lift Grand Mall (Lt.1) - Tekan (E) ke Atap Mall', type: 'elevator', elevatorId: mallElevator.id, x: -26.5, y: 0.18, z: 20, radius: 4.8 },
    { id: 'zone_elev_mall_1', label: 'Lift Grand Mall (Atap) - Tekan (E) Turun ke Lobi', type: 'elevator', elevatorId: mallElevator.id, x: -23.5, y: 15.52, z: 20, radius: 5.0 }
  );

  // --- 2. SKYLINE HOTEL & APARTEMEN (Tall 5-Floor Enterable Skyscraper + Working Lift + Beds + Rooftop Panorama!) ---
  const hotelRes = createEnterableSkyscraper({
    id: 'core_hotel',
    name: 'Skyline Hotel & Apartemen',
    x: 20,
    y: 0,
    z: -20,
    rotY: -Math.PI / 2,
    width: 18,
    depth: 18,
    numFloors: 5,
    floorHeight: 4.6,
    bodyColor: 0x0284c7,
    accentColor: 0xf59e0b,
  });
  scene.add(hotelRes.group);
  for (const c of hotelRes.colliders) colliders.push(c);
  for (const w of hotelRes.walkables) walkables.push(w);
  for (const room of hotelRes.interiors) interiors.push(room);
  for (const z of hotelRes.interactZones) interactZones.push(z);
  elevators.push(hotelRes.elevator);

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
  // Sloped striped shop awning over storefront
  const shopAwning = new THREE.Mesh(
    new THREE.BoxGeometry(12.6, 0.18, 2.0),
    getPBRMat('shopAwning', 0xef4444, 0.5, 0.1)
  );
  shopAwning.position.set(0, 3.9, 6.2);
  shopAwning.rotation.x = 0.22;
  marketGroup.add(shopAwning);
  for (const sx of [-3.4, 3.4]) {
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 2.0, 4.6),
      getPBRMat('shelf', sx < 0 ? 0x3b82f6 : 0xf97316, 0.5, 0.1)
    );
    shelf.position.set(sx, 1.18, 0.2);
    marketGroup.add(shelf);
    colliders.push({ minX: -24 + sx - 0.7, maxX: -24 + sx + 0.7, minZ: -24.2, maxZ: -19.4, tag: 'interior_prop' });
  }
  const cooler = new THREE.Mesh(
    new THREE.BoxGeometry(8.5, 2.5, 1.1),
    getPBRMat('cooler', 0x38bdf8, 0.25, 0.4, 0x38bdf8, 0.2)
  );
  cooler.position.set(0, 1.42, -4.1);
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
  const rollingDoor = new THREE.Mesh(
    new THREE.BoxGeometry(6.3, 1.1, 0.28),
    getPBRMat('rollingDoor', 0x94a3b8, 0.4, 0.6)
  );
  rollingDoor.position.set(0, 4.3, -5.65);
  const toolBench = new THREE.Mesh(
    new THREE.BoxGeometry(7.5, 1.2, 1.4),
    getPBRMat('toolRed', 0xdc2626, 0.4, 0.4)
  );
  toolBench.position.set(0, 0.78, 4.5);
  workshopGroup.add(rollingDoor, toolBench);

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
  podium.position.set(0, 0.38, 0.5);
  showroomGroup.add(podium);

  interactZones.push({
    id: 'zone_car_shop',
    label: 'Showroom Kendaraan - Tekan INTERAKSI (E) Buka Toko & Spawn Mobil',
    type: 'car_shop',
    x: 22,
    z: 49,
    radius: 8.0,
  });

  // --- 6. MENARA SKYLINE PUSAT (Tall 6-Floor Enterable Skyscraper + Lift + Beds + 28m Rooftop Panorama!) ---
  const skylineTowerRes = createEnterableSkyscraper({
    id: 'core_skyline_tower',
    name: 'Menara Skyline Pusat',
    x: 20,
    y: 0,
    z: 20,
    rotY: -Math.PI / 2,
    width: 16,
    depth: 16,
    numFloors: 6,
    floorHeight: 4.6,
    bodyColor: 0x4f46e5,
    accentColor: 0x38bdf8,
  });
  scene.add(skylineTowerRes.group);
  for (const c of skylineTowerRes.colliders) colliders.push(c);
  for (const w of skylineTowerRes.walkables) walkables.push(w);
  for (const room of skylineTowerRes.interiors) interiors.push(room);
  for (const z of skylineTowerRes.interactZones) interactZones.push(z);
  elevators.push(skylineTowerRes.elevator);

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
    colliders.push({ minX: px - 0.4, maxX: px + 0.4, minZ: -18.4, maxZ: -17.6, tag: 'gas_pillar' });
  });
  const pumpIsland = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 2.1, 4.5),
    getPBRMat('pump', 0xfacc15, 0.4, 0.3)
  );
  pumpIsland.position.set(-58, 1.05, -18);
  scene.add(pumpIsland);
  colliders.push({ minX: -58.8, maxX: -57.2, minZ: -20.4, maxZ: -15.6, tag: 'gas_pump' });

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

  // =========================================================================
  // 8b. INTERACTIVE RETAIL SHOPS WITH FRONT ILLUSTRATED ETALASE SHOWCASE ARTWORK!
  // =========================================================================
  const addRetailShop = (
    shopId: string,
    title: string,
    x: number,
    z: number,
    facing: 'west' | 'east',
    wallColor: number,
    awningColor: number,
    accentColor: number,
    propKind: 'ice_cream' | 'coffee' | 'bakso' | 'souvenir'
  ) => {
    const shopGroup = createRetailShopGroup(shopId, title, wallColor, awningColor, accentColor, propKind);
    shopGroup.position.set(x, 0, z);
    const rotY = facing === 'west' ? -Math.PI / 2 : Math.PI / 2;
    shopGroup.rotation.y = rotY;
    scene.add(shopGroup);

    const w = 9.2;
    const d = 7.4;
    colliders.push({
      minX: x - d / 2 - 0.5,
      maxX: x + d / 2 + 0.5,
      minZ: z - w / 2 - 0.5,
      maxZ: z + w / 2 + 0.5,
      tag: 'retail_shop',
    });

    const frontOffsetX = facing === 'west' ? -(d / 2 + 2.4) : d / 2 + 2.4;
    interactZones.push({
      id: `zone_shop_${shopId}`,
      label: `${title} - Tekan (E) untuk Belanja & Beli Jajanan`,
      type: 'retail_shop',
      shopId,
      x: x + frontOffsetX,
      z,
      radius: 7.5,
    });
  };

  addRetailShop('ice_cream', 'Kedai Es Krim Gelato Ceria', 17, 86, 'west', 0xfce7f3, 0xec4899, 0xf472b6, 'ice_cream');
  addRetailShop('cafe_bakery', 'Kafe Kopi Senja & Bakery', -17, 86, 'east', 0xfef3c7, 0x92400e, 0xf59e0b, 'coffee');
  addRetailShop('bakso_noodle', 'Warung Bakso & Mie Juara', 56, -20, 'west', 0xffedd5, 0xdc2626, 0xf97316, 'bakso');
  addRetailShop('souvenir_snack', 'Toko Suvenir & Jajanan Taman', 56, 18, 'west', 0xede9fe, 0x7c3aed, 0x22d3ee, 'souvenir');

  // =========================================================================
  // 8c. TAMAN WAHANA REKREASI (Bianglala, Komidi Putar, Ayunan & Kora-Kora!)
  // =========================================================================
  const parkOriginX = 73;
  const parkOriginZ = 81;
  const parkPlaza = new THREE.Mesh(
    new THREE.BoxGeometry(42, 0.24, 34),
    getPBRMat('parkPlazaTile', 0xfde68a, 0.72, 0.05)
  );
  parkPlaza.position.set(parkOriginX, 0.12, parkOriginZ + 1.5);
  parkPlaza.receiveShadow = true;
  scene.add(parkPlaza);

  const amusementParkRes = createAmusementParkRides(parkOriginX, parkOriginZ);
  scene.add(amusementParkRes.group);

  // Colliders for major ride bases (Ferris wheel legs, Carousel center, Pirate ship supports)
  colliders.push(
    { minX: parkOriginX + 7.5, maxX: parkOriginX + 14.5, minZ: parkOriginZ - 7.0, maxZ: parkOriginZ - 1.5, tag: 'ride_ferris' },
    { minX: parkOriginX - 15.5, maxX: parkOriginX - 6.5, minZ: parkOriginZ - 9.5, maxZ: parkOriginZ - 0.5, tag: 'ride_carousel' },
    { minX: parkOriginX - 2.5, maxX: parkOriginX + 4.5, minZ: parkOriginZ + 7.2, maxZ: parkOriginZ + 12.8, tag: 'ride_kora' }
  );

  interactZones.push({
    id: 'zone_ferris_wheel',
    label: 'Bianglala Raksasa Taman Wahana - Tekan (E) untuk Naik Wahana',
    type: 'ferris_wheel',
    x: parkOriginX + 11,
    z: parkOriginZ + 3.5,
    radius: 8.5,
  });

  // Suburban Houses (All Enterable with Pitched Genteng Roofs, Porches, Glass Balconies, Fences & Trees!)
  const houseConfigs: { x: number; z: number; wall: number; roof: number; doorSide: 'east' | 'south'; balcony: boolean }[] = [
    { x: -65, z: 20, wall: 0xfef3c7, roof: 0xb91c1c, doorSide: 'east', balcony: true },
    { x: -65, z: 45, wall: 0xfde2e4, roof: 0xc2410c, doorSide: 'east', balcony: false },
    { x: -65, z: 70, wall: 0xd1fae5, roof: 0x334155, doorSide: 'east', balcony: true },
    { x: -20, z: -57, wall: 0xdbeafe, roof: 0x9a3412, doorSide: 'south', balcony: true },
    { x: 20, z: -57, wall: 0xffedd5, roof: 0xb91c1c, doorSide: 'south', balcony: false },
  ];
  houseConfigs.forEach((hc, idx) => {
    addEnterableSuburbanHouse(
      `Rumah Warga #${idx + 1}`,
      hc.x,
      hc.z,
      hc.wall,
      hc.roof,
      hc.doorSide,
      hc.balcony
    );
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
  colliders.push({ minX: -97.6, maxX: -92.4, minZ: -97.6, maxZ: -92.4, tag: 'monument' });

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

  const lampPoleGeo = new THREE.CylinderGeometry(0.1, 0.14, 5.5, 6);
  const lampHeadGeo = new THREE.BoxGeometry(0.6, 0.2, 0.4);
  for (let sz = -60; sz <= 60; sz += 30) {
    for (const sx of [-7.5, 7.5]) {
      const lamp = new THREE.Group();
      lamp.position.set(sx, 0, sz);
      const p = new THREE.Mesh(lampPoleGeo, poleMat);
      p.position.y = 2.75;
      const head = new THREE.Mesh(lampHeadGeo, bulbMat);
      head.position.set(sx < 0 ? 0.3 : -0.3, 5.5, 0);
      lamp.add(p, head);
      scene.add(lamp);
    }
  }

  // 9b. INTER-CITY SUSPENDED MONORAIL / KRL GANTUNG SYSTEM (5 CITIES, ~2.24 KM ELEVATED BOX-GIRDER!)
  const monorailStaticGroup = new THREE.Group();
  const monoSteelMat = getPBRMat('monoViaductSteel', 0x334155, 0.36, 0.72);
  const monoBeamMat = getPBRMat('monoBeamConcrete', 0x475569, 0.48, 0.42);
  const monoCyanMat = getPBRMat('monoStationCyan', 0x0284c7, 0.3, 0.34);
  const monoPlatMat = getPBRMat('monoPlat', 0xe2e8f0, 0.65, 0.12);
  const monoGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    roughness: 0.09,
    metalness: 0.16,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
  });
  const monoGlowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.65,
  });

  const monoSplinePts = getMonorailSplinePoints();
  const monoLoopLen = getMonorailLoopLength();
  const monoVecs = monoSplinePts.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const monoCurve = new THREE.CatmullRomCurve3(monoVecs, true, 'catmullrom', 0.25);

  // Single continuous low-poly overhead box-girder guideway beam (4 radial sides = crisp rectangular beam, 1 draw call!)
  const beamTubeGeo = new THREE.TubeGeometry(monoCurve, 220, 0.68, 4, true);
  const beamMesh = new THREE.Mesh(beamTubeGeo, monoBeamMat);
  monorailStaticGroup.add(beamMesh);

  // Thin glowing cyan power-rail trim directly along the top of the box-girder (1 draw call!)
  const topTrimVecs = monoSplinePts.map((p) => new THREE.Vector3(p.x, p.y + 0.66, p.z));
  const topTrimCurve = new THREE.CatmullRomCurve3(topTrimVecs, true, 'catmullrom', 0.25);
  const trimMesh = new THREE.Mesh(new THREE.TubeGeometry(topTrimCurve, 180, 0.14, 4, true), monoGlowMat);
  monorailStaticGroup.add(trimMesh);

  // Build Cantilevered Inverted-L Viaduct Piers & 5 Full-Scale Elevated KRL Gantung Stations
  const samplesPerSeg = Math.max(1, Math.round(monoSplinePts.length / CABLE_CAR_TOWERS.length));
  const nMonoNodes = CABLE_CAR_TOWERS.length;

  for (let i = 0; i < nMonoNodes; i++) {
    const t = CABLE_CAR_TOWERS[i];
    const sIdx = (i * samplesPerSeg) % monoSplinePts.length;
    const sp = monoSplinePts[sIdx];
    const spNext = monoSplinePts[(sIdx + 1) % monoSplinePts.length];
    const spPrev = monoSplinePts[(sIdx - 1 + monoSplinePts.length) % monoSplinePts.length];
    const yaw = Math.atan2(spNext.x - spPrev.x, spNext.z - spPrev.z);
    const groundY = Math.max(0, getTerrainHeight(sp.x, sp.z));
    const beamY = sp.y;
    const colHeight = Math.max(8, beamY - groundY + 1.4);

    // Offset support column 3.6m to the side (+localX) so hanging KRL cars glide cleanly under the cantilever!
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const colWorldX = sp.x + rightX * 3.6;
    const colWorldZ = sp.z + rightZ * 3.6;

    const pierGroup = new THREE.Group();
    pierGroup.position.set(sp.x, groundY, sp.z);
    pierGroup.rotation.y = yaw;

    // Inverted-L steel viaduct column + footing + top cantilever arm cradling the box-girder beam
    const footing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.8, 2.6), gbConcMat);
    footing.position.set(3.6, 0.2, 0);
    const column = new THREE.Mesh(new THREE.BoxGeometry(1.15, colHeight, 1.15), monoSteelMat);
    column.position.set(3.6, colHeight * 0.5 - 0.3, 0);
    column.castShadow = true;
    const armBeam = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.95, 1.15), monoSteelMat);
    armBeam.position.set(1.8, beamY - groundY + 0.65, 0);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.65), monoCyanMat);
    brace.position.set(2.6, beamY - groundY - 0.35, 0);
    brace.rotation.z = 0.68;
    pierGroup.add(footing, column, armBeam, brace);

    // Keep viaduct column solid (placed cleanly off-road!)
    colliders.push({
      minX: colWorldX - 1.0,
      maxX: colWorldX + 1.0,
      minZ: colWorldZ - 1.0,
      maxZ: colWorldZ + 1.0,
      tag: 'monorail_pier',
    });

    // If this waypoint is a Monorail / KRL Station, build a landmark Elevated KRL Station + Ground Concourse!
    if (t.isStation && t.stationId && t.stationName) {
      const platY = beamY - groundY - 4.35; // Flush with hanging KRL doors!

      // 1. Ground-Level Entrance Plaza & Ticket Concourse Hall
      const plazaPad = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.3, 14.5), monoPlatMat);
      plazaPad.position.set(4.8, 0.15, 0);
      plazaPad.receiveShadow = true;

      const concourseRoof = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.42, 13.8), monoCyanMat);
      concourseRoof.position.set(4.8, 4.1, 0);
      concourseRoof.castShadow = true;

      const signHeaderFront = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.58, 0.22), monoGlowMat);
      signHeaderFront.position.set(4.8, 4.45, 6.95);
      const signHeaderBack = signHeaderFront.clone();
      signHeaderBack.position.z = -6.95;

      // Tall Glass Elevator & Escalator Core connecting ground hall to elevated KRL platform
      const shaftH = Math.max(6, platY + 3.2);
      const glassCore = new THREE.Mesh(new THREE.BoxGeometry(3.4, shaftH, 4.6), monoGlassMat);
      glassCore.position.set(5.2, shaftH * 0.5, 0);
      const coreFrame = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.4, 4.75), monoSteelMat);
      coreFrame.position.set(5.2, shaftH, 0);

      for (const px of [1.2, 8.4]) {
        for (const pz of [-6.2, 6.2]) {
          const stCol = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 4.1, 6), monoSteelMat);
          stCol.position.set(px, 2.05, pz);
          pierGroup.add(stCol);
        }
      }

      // 2. Elevated 21m Boarding Platform Deck + Arched/Sleek Cyan Canopy Roof alongside the Hanging KRL!
      const elevPlatform = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.48, 21.5), monoPlatMat);
      elevPlatform.position.set(3.8, platY, 0);
      elevPlatform.castShadow = true;

      const safetyStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.5, 21.5), railGuardMat);
      safetyStripe.position.set(1.78, platY + 0.02, 0);

      const elevCanopy = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.36, 22.0), monoCyanMat);
      elevCanopy.position.set(3.4, platY + 3.9, 0);

      const canopyGlow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 21.2), monoGlowMat);
      canopyGlow.position.set(0.65, platY + 3.9, 0);

      for (const pz of [-8.8, 0, 8.8]) {
        const canopyPost = new THREE.Mesh(new THREE.BoxGeometry(0.26, 3.9, 0.26), monoSteelMat);
        canopyPost.position.set(5.4, platY + 1.95, pz);
        pierGroup.add(canopyPost);
      }

      pierGroup.add(
        plazaPad,
        concourseRoof,
        signHeaderFront,
        signHeaderBack,
        glassCore,
        coreFrame,
        elevPlatform,
        safetyStripe,
        elevCanopy,
        canopyGlow
      );

      const zoneX = sp.x + rightX * 4.8;
      const zoneZ = sp.z + rightZ * 4.8;
      interactZones.push({
        id: `zone_${t.stationId}`,
        label: `${t.stationName} - Tekan (E) untuk Naik Monorel / KRL Gantung`,
        type: 'cable_car_station',
        x: zoneX,
        z: zoneZ,
        radius: 11.5,
      });
    }

    monorailStaticGroup.add(pierGroup);

    // Add 1 sleek mid-span viaduct pier on long inter-city stretches (> 145m) so the elevated girder looks solidly supported!
    const nextNode = CABLE_CAR_TOWERS[(i + 1) % nMonoNodes];
    if (Math.hypot(nextNode.x - t.x, nextNode.z - t.z) > 145) {
      const midIdx = (sIdx + Math.floor(samplesPerSeg * 0.5)) % monoSplinePts.length;
      const mp = monoSplinePts[midIdx];
      const mpNext = monoSplinePts[(midIdx + 1) % monoSplinePts.length];
      const mpPrev = monoSplinePts[(midIdx - 1 + monoSplinePts.length) % monoSplinePts.length];
      const midYaw = Math.atan2(mpNext.x - mpPrev.x, mpNext.z - mpPrev.z);
      const mRightX = Math.cos(midYaw);
      const mRightZ = -Math.sin(midYaw);
      let sideSign = 1;
      const checkColClear = (sign: number) => {
        const cx = mp.x + mRightX * 3.6 * sign;
        const cz = mp.z + mRightZ * 3.6 * sign;
        const mask = getProceduralRoadAndLakeMask(cx, cz);
        return mask.roadDist > 9.5 && mask.lakeDepth < 0.05 && !getWaterSurfaceAndDepth(cx, cz).inWater;
      };
      if (!checkColClear(1)) {
        if (checkColClear(-1)) {
          sideSign = -1;
        } else {
          sideSign = 0; // Skip pier if span crosses straight over water/road
        }
      }
      if (sideSign !== 0) {
        const midGroundY = Math.max(0, getTerrainHeight(mp.x, mp.z));
        const midColH = Math.max(8, mp.y - midGroundY + 1.4);

        const midPier = new THREE.Group();
        midPier.position.set(mp.x, midGroundY, mp.z);
        midPier.rotation.y = midYaw;

        const mFoot = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.8, 2.4), gbConcMat);
        mFoot.position.set(3.6 * sideSign, 0.2, 0);
        const mCol = new THREE.Mesh(new THREE.BoxGeometry(1.05, midColH, 1.05), monoSteelMat);
        mCol.position.set(3.6 * sideSign, midColH * 0.5 - 0.3, 0);
        const mArm = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.9, 1.05), monoSteelMat);
        mArm.position.set(1.8 * sideSign, mp.y - midGroundY + 0.65, 0);
        midPier.add(mFoot, mCol, mArm);
        monorailStaticGroup.add(midPier);
      }
    }
  }
  scene.add(monorailStaticGroup);

  // Spawn 2 Sleek 3-Car Articulated Suspended Monorail / KRL Gantung Trains on opposite halves of the 2.24km loop!
  const krlAccents = [0x0284c7, 0x10b981];
  const monorailTrains: SuspendedMonorailTrainInstance[] = [];
  const monorailDists: number[] = [];
  krlAccents.forEach((col, idx) => {
    const trainSet = createSuspendedMonorailSet(col);
    const d0 = (idx / krlAccents.length) * monoLoopLen;
    trainSet.cars.forEach((car, cIdx) => {
      const sp = sampleCableCarAtDist(d0 - cIdx * 9.35);
      car.position.set(sp.x, sp.y, sp.z);
      car.rotation.y = sp.yaw;
    });
    scene.add(trainSet.group);
    monorailTrains.push(trainSet);
    monorailDists.push(d0);
  });
  const initCableSample = sampleCableCarAtDist(0);

  // Freeze static Core City matrices (huge per-frame CPU savings; skip train, monorail KRL, rides, gates, and animated water)
  const dynamicCoreRoots = new Set<THREE.Object3D>([train.group, waterMesh, amusementParkRes.group]);
  gateArms.forEach((g) => dynamicCoreRoots.add(g));
  monorailTrains.forEach((m) => dynamicCoreRoots.add(m.group));
  scene.updateMatrixWorld(true);
  for (const child of scene.children) {
    if (dynamicCoreRoots.has(child) || child instanceof THREE.Light) continue;
    child.traverse((obj) => {
      if (dynamicCoreRoots.has(obj)) return;
      obj.matrixAutoUpdate = false;
    });
  }

  // 10. Volumetric Clouds spread over expanded sky (shared geometries for minimal memory & GPU state)
  const clouds = new THREE.Group();
  const cloudMat = getPBRMat('cloud', 0xffffff, 0.95, 0.0);
  const cloudGeo1 = new THREE.BoxGeometry(12, 3.6, 7);
  const cloudGeo2 = new THREE.BoxGeometry(7, 4.6, 5.5);
  for (let c = 0; c < 28; c++) {
    const cCluster = new THREE.Group();
    const cx = -760 + ((c * 283) % 1520);
    const cz = -760 + ((c * 347) % 1020);
    const cy = 52 + (c % 5) * 6;
    cCluster.position.set(cx, cy, cz);

    const p1 = new THREE.Mesh(cloudGeo1, cloudMat);
    const p2 = new THREE.Mesh(cloudGeo2, cloudMat);
    p2.position.set(2.5, 0.9, 0);
    p1.matrixAutoUpdate = false;
    p2.matrixAutoUpdate = false;
    p1.updateMatrix();
    p2.updateMatrix();
    cCluster.add(p1, p2);
    clouds.add(cCluster);
  }
  scene.add(clouds);

  let cachedChunkCollidersRef: ColliderBox[] | null = null;
  let cachedMergedColliders: ColliderBox[] = colliders;
  const getAllActiveColliders = (): ColliderBox[] => {
    const active = chunkManager.getActiveColliders();
    if (active.length === 0) return colliders;
    if (active !== cachedChunkCollidersRef) {
      cachedChunkCollidersRef = active;
      cachedMergedColliders = colliders.concat(active);
    }
    return cachedMergedColliders;
  };

  let cachedChunkInteriorsRef: InteriorBounds[] | null = null;
  let cachedMergedInteriors: InteriorBounds[] = interiors;
  const getAllActiveInteriors = (): InteriorBounds[] => {
    const active = chunkManager.getActiveInteriors();
    if (active.length === 0) return interiors;
    if (active !== cachedChunkInteriorsRef) {
      cachedChunkInteriorsRef = active;
      cachedMergedInteriors = interiors.concat(active);
    }
    return cachedMergedInteriors;
  };

  let cachedChunkZonesRef: InteractZone[] | null = null;
  let cachedMergedZones: InteractZone[] = interactZones;
  const getAllActiveInteractZones = (): InteractZone[] => {
    const active = chunkManager.getActiveInteractZones();
    if (active.length === 0) return interactZones;
    if (active !== cachedChunkZonesRef) {
      cachedChunkZonesRef = active;
      cachedMergedZones = interactZones.concat(active);
    }
    return cachedMergedZones;
  };

  let cachedChunkElevRef: ElevatorDef[] | null = null;
  let cachedMergedElevs: ElevatorDef[] = elevators;
  const getAllActiveElevators = (): ElevatorDef[] => {
    const active = chunkManager.getActiveElevators();
    if (active.length === 0) return elevators;
    if (active !== cachedChunkElevRef) {
      cachedChunkElevRef = active;
      cachedMergedElevs = elevators.concat(active);
    }
    return cachedMergedElevs;
  };

  let cachedChunkParksRef: AmusementParkAnimRefs[] | null = null;
  let cachedMergedParks: AmusementParkAnimRefs[] = [amusementParkRes.anim];
  const getAllActiveAmusementParks = (): AmusementParkAnimRefs[] => {
    const active = chunkManager.getActiveAmusementParks();
    if (active.length === 0) return [amusementParkRes.anim];
    if (active !== cachedChunkParksRef) {
      cachedChunkParksRef = active;
      cachedMergedParks = [amusementParkRes.anim, ...active];
    }
    return cachedMergedParks;
  };

  const initialSample = sampleRailAtDist(0);

  return {
    colliders,
    interiors,
    interactZones,
    elevators,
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
    cableCar: {
      trains: monorailTrains,
      trainDists: monorailDists,
      activeTrainIdx: 0,
      dwellTimer: 0,
      stoppedAtStationId: null,
      leadX: initCableSample.x,
      leadY: initCableSample.y,
      leadZ: initCableSample.z,
    },
    amusementPark: amusementParkRes.anim,
    waterMesh,
    streetLightBulbs,
    clouds,
    chunkManager,
    getGroundHeight,
    getAllActiveColliders,
    getAllActiveInteriors,
    getAllActiveInteractZones,
    getAllActiveElevators,
    getAllActiveAmusementParks,
  };
}
