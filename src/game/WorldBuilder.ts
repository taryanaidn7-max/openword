import * as THREE from 'three';
import { BusStopDestination, ColliderBox, ElevatorDef, InteractZone } from './types';
import {
  getPBRMat,
  createTrainSet,
  createExpressTrainSet,
  TrainInstance,
  createSuspendedMonorailSet,
  SuspendedMonorailTrainInstance,
  createFurnishedBed,
  createAmusementParkRides,
  AmusementParkAnimRefs,
  createDoubleDoorElevatorFacade,
  createEnterableSkyscraper,
  createRetailShopGroup,
  createBusStopMesh,
  createFishMarketStallGroup,
  createCampingTentMesh,
  createCampfireGroup,
  createSakuraTreeGroup,
  createParkBenchMesh,
  getArchGlassMat,
  getBilingualSignMaterial,
  buildOuterFoliageCardsGeometry,
  buildInnerFullFoliageCardsGeometry,
  createOuterFoliageLeafMaterial,
  createDetailedPalmTreeGroup,
  createTunnelEarthMoundGroup,
  getAmusementColorMat,
  getBridgeAccentMat,
  getStreetLampConeGeometry,
  getStreetLampPoolGeometry,
  getStreetLampGlowMaterials,
  createHelipadGroup,
  createAgriWarehouseGroup,
  createSkateparkArenaGroup,
  getGiantSlideWalkables,
  getSkateparkWalkables,
  HalfPipeDef,
} from './AssetBuilder';
import {
  CABLE_CAR_TOWERS,
  CAMPING_AREA_BOUNDS,
  CORE_BUS_DESTINATIONS,
  ChunkManager,
  GRAND_LAKE_BOUNDS,
  GraphicsQuality,
  InteriorBounds,
  SAKURA_PARK_BOUNDS,
  TRAIN_STATIONS,
  EXPRESS_RAIL_STATIONS,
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
  getRiverFootbridgeHeight,
  getTerrainHeight,
  getWaterSurfaceAndDepth,
  getWorldGroundHeight,
  isBlockedByAnyBusStop,
  sampleCableCarAtDist,
  sampleExpressRailAtDist,
  sampleRailAtDist,
} from './ChunkManager';
import { createUndergroundBoxTunnelAssembly } from './PersonalCityBuilder';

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

export interface ExpressRailwaySystem {
  train: TrainInstance;
  trainDist: number;
  dwellTimer: number;
  stoppedAtStationId: string | null;
  trainX: number;
  trainY: number;
  trainZ: number;
}

export interface WorldContext {
  colliders: ColliderBox[];
  interiors: InteriorBounds[];
  interactZones: InteractZone[];
  elevators: ElevatorDef[];
  trafficLights: TrafficLightGroup[];
  railway: RailwaySystem;
  expressRailway: ExpressRailwaySystem;
  cableCar: CableCarSystem;
  amusementPark: AmusementParkAnimRefs;
  halfPipeDef: HalfPipeDef;
  campfireFlames: THREE.Group[];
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
  getAllActiveBusStops: () => BusStopDestination[];
}

export const SKATEPARK_ORIGIN = { x: 21.5, z: 72.0 } as const;

/**
 * Generates the core city landmarks, enterable buildings, lakes, bridges, beach cove,
 * railway, and initializes the ChunkManager that streams terrain, outer highways,
 * countryside districts, and varied foliage as the player explores.
 */
export function buildOpenWorld(
  targetScene: THREE.Object3D,
  initialX = 0,
  initialZ = 14,
  initialQuality: GraphicsQuality = 'medium'
): WorldContext {
  const colliders: ColliderBox[] = [];
  const interiors: InteriorBounds[] = [];
  const walkables: WalkableSurface[] = [];
  const interactZones: InteractZone[] = [];
  const elevators: ElevatorDef[] = [];
  const campfireFlames: THREE.Group[] = [];
  const trafficLights: TrafficLightGroup[] = [];
  const streetLightBulbs: THREE.MeshStandardMaterial[] = [];

  // 1. Initialize Chunk Streaming Manager (initial update runs after Core City ingestion so Core colliders/walkables are known)
  const chunkManager = new ChunkManager(targetScene);
  chunkManager.setGraphicsQuality(initialQuality);

  // Stage Core City static landmarks, trees, bridges, lamps, and water so ChunkManager
  // merges them by material per 64x64m chunk and streams them in/out with player movement.
  const scene = new THREE.Group();

  const matchesWalkable = (w: WalkableSurface, x: number, z: number): boolean => {
    if (w.shape === 'circle' && w.centerX !== undefined && w.centerZ !== undefined && w.radius !== undefined) {
      return Math.hypot(x - w.centerX, z - w.centerZ) <= w.radius;
    }
    return x >= w.minX && x <= w.maxX && z >= w.minZ && z <= w.maxZ;
  };

  const getGroundHeight = (x: number, z: number, refY?: number): number => {
    let h = getWorldGroundHeight(x, z, refY);
    const maxStepY = refY !== undefined ? refY + 1.35 : h + 2.5;
    for (let i = 0; i < walkables.length; i++) {
      const w = walkables[i];
      if (matchesWalkable(w, x, z)) {
        const sy = evaluateWalkableSurfaceY(w, x, z);
        if (sy <= maxStepY && sy > h) {
          h = sy;
        }
      }
    }
    const activeWalkables = chunkManager.getActiveWalkables();
    for (let i = 0; i < activeWalkables.length; i++) {
      const w = activeWalkables[i];
      if (matchesWalkable(w, x, z)) {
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
    lakeSandPos.setY(i, 0.02 - 0.96 * smooth);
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
    const bwDeck = new THREE.Mesh(new THREE.BoxGeometry(84, 0.35, 6.6), boardwalkMat);
    bwDeck.position.set(side * 50, 0.45, 116.5);
    bwDeck.receiveShadow = true;
    grandLakeGroup.add(bwDeck);
    for (let bx = 12; bx <= 90; bx += 6) {
      const wx = side * bx;
      const bPost = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 1.2, 6), woodMat);
      bPost.position.set(wx, 1.05, 119.5);
      grandLakeGroup.add(bPost);
      if (bx % 18 === 0) {
        const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.45, 0.35), lanternGlowMat);
        lantern.position.set(wx, 1.8, 119.5);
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
  buildLakePier(-36, 119, 142); // North Fishing Pier (south of boardwalk, clear of road!)
  buildLakePier(36, 119, 142);  // North JetSki & Boat Marina Pier
  buildLakePier(28, 330, 354);  // South Shore Landmass Marina Pier

  const pierBench = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.4, 0.8), woodMat);
  pierBench.position.set(-36, 0.9, 141);
  const lifeBuoy = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.14, 8, 16),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 })
  );
  lifeBuoy.position.set(-33.2, 1.2, 141);
  grandLakeGroup.add(pierBench, lifeBuoy);

  interactZones.push(
    {
      id: 'zone_beach_fishing',
      label: 'Dermaga Pancing Danau Raya - Tekan MEMANCING (F) / (E)',
      type: 'fishing',
      x: -36,
      z: 139,
      radius: 9.5,
    },
    {
      id: 'zone_pier_bench',
      label: 'Bangku Dermaga Danau Raya - Tekan (E) untuk Duduk',
      type: 'park_bench',
      x: -36,
      y: 1.10,
      z: 141,
      seatYaw: Math.PI,
      radius: 3.4,
    },
    {
      id: 'zone_marina_fishing',
      label: 'Dermaga Marina Danau Raya - Naik Perahu/JetSki atau Mancing',
      type: 'fishing',
      x: 36,
      z: 139,
      radius: 9.5,
    }
  );

  // High-detail Tropical Coconut Palm Trees along North & South Lake Shores (clear of Bridge X = 0 & Boardwalk!)
  const palmPositions = [
    { x: -62, z: 123 }, { x: -46, z: 124 }, { x: -20, z: 123 },
    { x: 20, z: 123 }, { x: 48, z: 124 }, { x: 68, z: 123 },
    { x: -58, z: 352 }, { x: -24, z: 352 }, { x: 44, z: 352 }, { x: 72, z: 352 },
  ];
  palmPositions.forEach((pos, pIdx) => {
    const palm = createDetailedPalmTreeGroup(0.95 + (pIdx % 3) * 0.14, pIdx % 2 === 0 ? 1 : -1);
    palm.position.set(pos.x, 0, pos.z);
    palm.rotation.y = (pIdx * 1.17) % (Math.PI * 2);
    grandLakeGroup.add(palm);
    colliders.push({
      minX: pos.x - 0.55,
      maxX: pos.x + 0.55,
      minZ: pos.z - 0.55,
      maxZ: pos.z + 0.55,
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
    const segs = 80;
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
      const z0 = 112.2 + (252.8 * i) / segs;
      const z1 = 112.2 + (252.8 * (i + 1)) / segs;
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
  buildBridgeRibbon(14.0, 0.62, -0.02, 0, gbConcMat);
  buildBridgeRibbon(11.4, 0, 0.01, 0, gbAsphaltMat);
  buildBridgeRibbon(1.2, 0.2, 0.14, -6.3, gbSidewalkMat);
  buildBridgeRibbon(1.2, 0.2, 0.14, 6.3, gbSidewalkMat);
  buildBridgeRibbon(0.26, 0.22, 1.05, -6.82, gbTowerMat);
  buildBridgeRibbon(0.26, 0.22, 1.05, 6.82, gbTowerMat);
  // Glowing golden architectural accent ribbons running along both outer edges of the Grand Bridge at night
  const bridgeGoldGlow = getBridgeAccentMat(0);
  const bridgeCyanGlow = getBridgeAccentMat(1);
  const bridgeAmberGlow = getBridgeAccentMat(2);
  buildBridgeRibbon(0.16, 0.16, 0.72, -6.96, bridgeGoldGlow);
  buildBridgeRibbon(0.16, 0.16, 0.72, 6.96, bridgeGoldGlow);

  const lampConeGeo = getStreetLampConeGeometry();
  const lampPoolGeo = getStreetLampPoolGeometry();
  const { coneMat: lampConeMat, poolMat: lampPoolMat } = getStreetLampGlowMaterials();

  // Dashed yellow centerline & guardrail posts + streetlamps (with High-mode wide volumetric glow)
  for (let z = 116; z <= 358; z += 10) {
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

    if ((z - 116) % 20 === 0) {
      for (const sx of [-6.5, 6.5]) {
        const lPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 4.2, 6), gbConcMat);
        lPole.position.set(sx, y + 2.1, z);
        const bulbX = sx > 0 ? sx - 0.35 : sx + 0.35;
        const lBulb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.35), gbLampMat);
        lBulb.position.set(bulbX, y + 4.2, z);
        const bCone = new THREE.Mesh(lampConeGeo, lampConeMat);
        bCone.position.set(bulbX, y + 4.12, z);
        bCone.scale.set(0.95, 4.05 / 4.9, 0.95);
        const bPool = new THREE.Mesh(lampPoolGeo, lampPoolMat);
        bPool.position.set(sx > 0 ? sx - 1.2 : sx + 1.2, y + 0.08, z);
        bPool.rotation.x = pitch;
        bPool.scale.set(0.88, 1, 0.88);
        bridgeGroup.add(lPole, lBulb, bCone, bPool);
        colliders.push({
          minX: sx - 0.36,
          maxX: sx + 0.36,
          minZ: z - 0.36,
          maxZ: z + 0.36,
          minY: y,
          maxY: y + 4.5,
          tag: 'street_lamp',
        });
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

  // Twin Majestic Suspension Bridge Towers at Z = 185 and Z = 285 with architectural night LED illumination
  const towerStripGeo = new THREE.BoxGeometry(0.18, 14.5, 0.18);
  const crossStripGeo = new THREE.BoxGeometry(13.6, 0.22, 0.22);
  for (const tz of [185, 285]) {
    for (const sx of [-6.7, 6.7]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.35, 19.5, 1.65), gbTowerMat);
      leg.position.set(sx, 9.0, tz);
      leg.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 1.9), gbCableMat);
      cap.position.set(sx, 19.1, tz);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.2 })
      );
      beacon.position.set(sx, 19.75, tz);
      // Vertical architectural uplight bars along front & back tower leg corners
      for (const zFace of [-0.88, 0.88]) {
        const legGlow = new THREE.Mesh(towerStripGeo, bridgeGoldGlow);
        legGlow.position.set(sx, 11.4, tz + zFace);
        bridgeGroup.add(legGlow);
      }
      const outerStrip = new THREE.Mesh(towerStripGeo, bridgeCyanGlow);
      outerStrip.position.set(sx + (sx > 0 ? 0.74 : -0.74), 11.4, tz);
      bridgeGroup.add(leg, cap, beacon, outerStrip);
    }
    // Upper & Middle Portal Cross-Beams with glowing horizontal accent strips
    for (const cy of [10.5, 14.5, 18.2]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(14.2, 1.0, 1.15), gbTowerMat);
      beam.position.set(0, cy, tz);
      beam.castShadow = true;
      bridgeGroup.add(beam);
      for (const zFace of [-0.62, 0.62]) {
        const beamGlow = new THREE.Mesh(crossStripGeo, cy > 17 ? bridgeGoldGlow : bridgeCyanGlow);
        beamGlow.position.set(0, cy, tz + zFace);
        bridgeGroup.add(beamGlow);
      }
    }
  }

  // Parabolic Main Suspension Cables + Vertical Suspender Rods + Glowing Night Cable Lights on both sides
  const cableOrbGeo = new THREE.SphereGeometry(0.24, 6, 6);
  for (const sx of [-6.7, 6.7]) {
    const cablePts = [
      new THREE.Vector3(sx, 2.4, 126),
      new THREE.Vector3(sx, 9.6, 156),
      new THREE.Vector3(sx, 19.0, 185),
      new THREE.Vector3(sx, 10.6, 210),
      new THREE.Vector3(sx, 7.6, 235),
      new THREE.Vector3(sx, 10.6, 260),
      new THREE.Vector3(sx, 19.0, 285),
      new THREE.Vector3(sx, 9.6, 314),
      new THREE.Vector3(sx, 2.4, 344),
    ];
    const curve = new THREE.CatmullRomCurve3(cablePts);
    const cableGeo = new THREE.TubeGeometry(curve, 48, 0.22, 6, false);
    const cableMesh = new THREE.Mesh(cableGeo, gbCableMat);
    bridgeGroup.add(cableMesh);

    // Sweeping necklace of warm amber & gold fairy-lights along the suspension cable
    for (let i = 1; i < 36; i++) {
      const u = i / 36;
      const cp = curve.getPoint(u);
      const orb = new THREE.Mesh(cableOrbGeo, i % 2 === 0 ? bridgeGoldGlow : bridgeAmberGlow);
      orb.position.set(cp.x, cp.y + 0.28, cp.z);
      bridgeGroup.add(orb);
    }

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
    isNorthSouth: boolean,
    swTrimStart = 0,
    swTrimEnd = 0
  ) => {
    const roadGroup = new THREE.Group();
    const w = isNorthSouth ? width : length;
    const d = isNorthSouth ? length : width;
    const swLen = Math.max(0.5, length - swTrimStart - swTrimEnd);
    const swOff = (swTrimStart - swTrimEnd) * 0.5;
    const swW = isNorthSouth ? width + 2.6 : swLen;
    const swD = isNorthSouth ? swLen : width + 2.6;

    const sw = new THREE.Mesh(new THREE.BoxGeometry(swW, 0.14, swD), sidewalkMat);
    sw.position.set(isNorthSouth ? x : x + swOff, 0.07, isNorthSouth ? z + swOff : z);
    sw.receiveShadow = true;
    roadGroup.add(sw);

    const rMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), roadMat);
    rMesh.rotation.x = -Math.PI / 2;
    rMesh.position.set(x, 0.16, z);
    rMesh.receiveShadow = true;
    roadGroup.add(rMesh);

    const crossCoords = [-105, -40, 0, 40, 105];
    const numDashes = Math.max(1, Math.floor(length / 7));
    for (let i = -numDashes / 2; i < numDashes / 2; i++) {
      const offset = (i + 0.5) * 7;
      const worldCoord = (isNorthSouth ? z : x) + offset;
      if (crossCoords.some((c) => Math.abs(worldCoord - c) < 7.8)) continue;
      const dashW = isNorthSouth ? 0.25 : 3.2;
      const dashD = isNorthSouth ? 3.2 : 0.25;
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(dashW, dashD), lineYellowMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(isNorthSouth ? x : x + offset, 0.185, isNorthSouth ? z + offset : z);
      roadGroup.add(dash);
    }

    scene.add(roadGroup);
  };

  // Continuous Non-Overlapping North-South Core Arteries (Z = -111 .. +111, X = 0 extends to Grand Bridge Z = +112.2)
  createRoadSegment(-105, 0, 222, 12, true, -1.3, -1.3);
  createRoadSegment(-40, 0, 222, 12, true, -1.3, -1.3);
  createRoadSegment(0, 0.6, 223.2, 12, true, -1.3, 0);
  createRoadSegment(40, 0, 222, 12, true, -1.3, -1.3);
  createRoadSegment(105, 0, 222, 12, true, -1.3, -1.3);

  // Disjoint East-West Segments cleanly spanning between the 5 NS arteries (zero asphalt or sidewalk overlap!)
  const ewSpans: [number, number][] = [
    [-99, -46],
    [-34, -6],
    [6, 34],
    [46, 99],
  ];
  for (const roadZ of [-105, -40, 40, 105]) {
    for (const [x0, x1] of ewSpans) {
      createRoadSegment((x0 + x1) * 0.5, roadZ, x1 - x0, 12, false, 1.3, 1.3);
    }
  }
  for (const [x0, x1] of [
    [-99, -46],
    [-34, -6],
    [6, 34],
    [46, 80],
  ] as [number, number][]) {
    const isEastCap = x1 === 80;
    createRoadSegment((x0 + x1) * 0.5, 0, x1 - x0, 12, false, 1.3, isEastCap ? -1.3 : 1.3);
  }

  // -------------------------------------------------------------
  // OPEN DRIVE-THROUGH MOUNTAIN PASS TUNNELS TO EXPANDED GTA MAP
  // Terowongan Barat (X = -111..-136, Z = 0) & Terowongan Utara (X = 0, Z = -111..-136)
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

    // Road floor through tunnel (flush with -111 Core Road outer edge, zero overlap)
    const tRoad = new THREE.Mesh(new THREE.PlaneGeometry(12, 25), roadMat);
    tRoad.rotation.x = -Math.PI / 2;
    tRoad.position.set(0, 0.16, -12.5);
    tGroup.add(tRoad);

    // Side concrete walls (hollow inside: clear 12m roadway from -6.0 to +6.0!)
    for (const sx of [-7.5, 7.5]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 7.2, 24), tunnelConcreteMat);
      wall.position.set(sx, 3.6, -12);
      wall.castShadow = true;
      tGroup.add(wall);
    }

    // Tunnel roof slab above roadway (y = 6.4 to 8.4)
    const roof = new THREE.Mesh(new THREE.BoxGeometry(18, 2.0, 24), tunnelConcreteMat);
    roof.position.set(0, 7.4, -12);
    roof.castShadow = true;
    tGroup.add(roof);

    // Continuous sculpted earthen hillside mound burying the tunnel roof & flanks naturally
    const earthMound = createTunnelEarthMoundGroup(24, 9.0, 8.4, Math.round(Math.abs(tx) * 7 + Math.abs(tz) * 13 + 5));
    tGroup.add(earthMound);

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

  const deckTopY = 4.38; // Deck underside = 4.00m (> train roof 3.88m!) with gentler 18.5m ramps
  const rampDropY = deckTopY - 0.16;
  const rampRunZ = 18.5;
  const rampLen = Math.hypot(rampRunZ, rampDropY) + 0.35;
  const rampAngle = Math.atan2(rampDropY, rampRunZ);
  const rampCenterY = 0.16 + rampDropY * 0.5 - 0.25;

  const northRamp = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, rampLen), roadMat);
  northRamp.position.set(0, rampCenterY, -83.25);
  northRamp.rotation.x = -rampAngle;
  northRamp.receiveShadow = true;
  railOverpassGroup.add(northRamp);

  const centerDeck = new THREE.Mesh(new THREE.BoxGeometry(12, 0.38, 8.6), roadMat);
  centerDeck.position.set(0, deckTopY - 0.19, -70);
  centerDeck.castShadow = true;
  centerDeck.receiveShadow = true;
  railOverpassGroup.add(centerDeck);

  const southRamp = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, rampLen), roadMat);
  southRamp.position.set(0, rampCenterY, -56.75);
  southRamp.rotation.x = rampAngle;
  southRamp.receiveShadow = true;
  railOverpassGroup.add(southRamp);

  // Sturdy concrete bridge piers flanking the railway tracks (Z = -74.0 & -66.0 — 100% clear of train!)
  const pierGeo = new THREE.BoxGeometry(1.35, deckTopY - 0.35, 1.35);
  for (const px of [-5.6, 5.6]) {
    for (const pz of [-74.0, -66.0]) {
      const pier = new THREE.Mesh(pierGeo, gbConcMat);
      pier.position.set(px, (deckTopY - 0.35) * 0.5, pz);
      pier.castShadow = true;
      railOverpassGroup.add(pier);
    }
  }

  for (const sideX of [-6.4, 6.4]) {
    const northRail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.15, rampLen), railGuardMat);
    northRail.position.set(sideX, rampCenterY + 0.72, -83.25);
    northRail.rotation.x = -rampAngle;

    const centerRail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.15, 8.6), railGuardMat);
    centerRail.position.set(sideX, deckTopY - 0.19 + 0.62, -70);

    const southRail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.15, rampLen), railGuardMat);
    southRail.position.set(sideX, rampCenterY + 0.72, -56.75);
    southRail.rotation.x = rampAngle;

    railOverpassGroup.add(northRail, centerRail, southRail);

    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(4.6, 0.32, 10, 24, Math.PI),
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

  // 5b. High Boat-Clearance River Bridge on Core East Connector (Z = -105, X = 110..160.1)
  const eastRiverBridgeGroup = new THREE.Group();
  const buildEastRiverRibbon = (widthZ: number, thickness: number, yOff: number, zOff: number, mat: THREE.Material) => {
    const segs = 28;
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
      const x0 = 111.0 + (49.0 * i) / segs;
      const x1 = 111.0 + (49.0 * (i + 1)) / segs;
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

  // Bank support piers safely outside the navigable river channel (X = 131.5 & X = 160 -> >26m open boat channel!)
  for (const px of [131.5, 160.0]) {
    const deckY = getCoreEastRiverBridgeHeight(px, -105);
    const pierH = deckY + 1.2;
    for (const pz of [-110.5, -99.5]) {
      const ePier = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.85, pierH, 8), gbConcMat);
      ePier.position.set(px, deckY - pierH * 0.5 - 0.15, pz);
      eastRiverBridgeGroup.add(ePier);
    }
  }
  // Elevated guardrails (minY = 2.0m so boats passing underneath NEVER collide!)
  for (const sideZ of [-111.55, -98.45]) {
    colliders.push({
      minX: 112,
      maxX: 161,
      minZ: sideZ - 0.35,
      maxZ: sideZ + 0.35,
      minY: 2.0,
      maxY: 4.5,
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
      if (isBlockedByAnyBusStop(inter.x + c.dx, inter.z + c.dz)) return;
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
      colliders.push({
        minX: inter.x + c.dx - 0.44,
        maxX: inter.x + c.dx + 0.44,
        minZ: inter.z + c.dz - 0.44,
        maxZ: inter.z + c.dz + 0.44,
        minY: 0,
        maxY: 5.4,
        tag: 'traffic_light_pole',
      });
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

  // Flat western & central straightaway (-172 to +112.5, length = 284.5, center = -29.75)
  const gravelBed = new THREE.Mesh(new THREE.BoxGeometry(284.5, 0.18, 4.4), gravelMat);
  gravelBed.position.set(-29.75, 0.09, railZ);
  railGroup.add(gravelBed);

  const railBar1 = new THREE.Mesh(new THREE.BoxGeometry(284.5, 0.14, 0.14), railSteelMat);
  railBar1.position.set(-29.75, 0.24, railZ - 0.9);
  const railBar2 = railBar1.clone();
  railBar2.position.z = railZ + 0.9;
  railGroup.add(railBar1, railBar2);

  // Wooden sleepers along flat straightaway (-170 to +110)
  const sleeperGeo = new THREE.BoxGeometry(0.45, 0.12, 2.8);
  const sleeperMesh = new THREE.InstancedMesh(sleeperGeo, woodMat, 113);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 113; i++) {
    dummy.position.set(-170 + i * 2.5, 0.17, railZ);
    dummy.updateMatrix();
    sleeperMesh.setMatrixAt(i, dummy.matrix);
  }
  sleeperMesh.instanceMatrix.needsUpdate = true;
  sleeperMesh.computeBoundingSphere();
  railGroup.add(sleeperMesh);

  // Gentle-Slope Elevated Steel Railway Viaduct across Inter-City River (X = 112.5..170, max ~11-17° grade!)
  const rBridgeSegs = 24;
  for (let i = 0; i < rBridgeSegs; i++) {
    const x0 = 112.5 + (57.5 * i) / rBridgeSegs;
    const x1 = 112.5 + (57.5 * (i + 1)) / rBridgeSegs;
    const xm = (x0 + x1) * 0.5;
    const y0 = getRailBridgeY(x0, railZ);
    const y1 = getRailBridgeY(x1, railZ);
    const ym = (y0 + y1) * 0.5;
    const len = Math.hypot(x1 - x0, y1 - y0) + 0.18;
    const tiltZ = Math.atan2(y1 - y0, x1 - x0);

    const rbGrp = new THREE.Group();
    rbGrp.position.set(xm, ym, railZ);
    rbGrp.rotation.z = tiltZ;

    const rDeckSlab = new THREE.Mesh(
      new THREE.BoxGeometry(len, ym > 0.25 ? 0.42 : 0.18, 4.4),
      ym > 0.25 ? gbConcMat : gravelMat
    );
    rDeckSlab.position.y = ym > 0.25 ? -0.1 : 0.09;
    const rLeft = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.14), railSteelMat);
    rLeft.position.set(0, 0.24, -0.9);
    const rRight = rLeft.clone();
    rRight.position.z = 0.9;
    const rTie = new THREE.Mesh(sleeperGeo, woodMat);
    rTie.position.set(0, 0.17, 0);
    rbGrp.add(rDeckSlab, rLeft, rRight, rTie);
    railGroup.add(rbGrp);
  }
  // Slim bank & approach piers cleanly UNDERNEATH the viaduct deck (never blocking boat channel or poking through deck)
  for (const rpx of [123.0, 133.5, 158.5, 168.0]) {
    const pyDeck = getRailBridgeY(rpx, railZ);
    const pierH = Math.max(0.8, pyDeck + 0.4);
    const rPier = new THREE.Mesh(new THREE.BoxGeometry(1.05, pierH, 3.6), gbConcMat);
    rPier.position.set(rpx, (pyDeck - 0.31) - pierH * 0.5, railZ);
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

    const signBar = new THREE.Mesh(new THREE.BoxGeometry(10.4, 1.05, 0.35), stationTrimMat);
    signBar.position.set(0, 4.75, 2.25);
    const stNameEnMap: Record<string, string> = {
      st_core: 'Central City Train Station',
      st_east: 'East City Train Station',
      st_northeast: 'Northeast Hub Train Station',
      st_snow_east: 'East Snow City Train Station',
      st_north: 'North Snow City Train Station',
      st_snow_west: 'West Snow City Train Station',
      st_northwest: 'Northwest Hub Train Station',
      st_west: 'West City Train Station',
    };
    const stSignMat = getBilingualSignMaterial(
      `rail_${st.id}`,
      st.name,
      stNameEnMap[st.id] ?? st.name,
      '#1d4ed8',
      'STASIUN KERETA API',
      'RAILWAY STATION'
    );
    const stSignFront = new THREE.Mesh(new THREE.PlaneGeometry(10.0, 0.92), stSignMat);
    stSignFront.position.set(0, 4.75, 2.44);
    const stSignBack = new THREE.Mesh(new THREE.PlaneGeometry(10.0, 0.92), stSignMat);
    stSignBack.position.set(0, 4.75, 2.06);
    stSignBack.rotation.y = Math.PI;
    // Also mount a city-facing station sign on the rear entrance side of the canopy
    const stCitySign = new THREE.Mesh(new THREE.PlaneGeometry(10.0, 0.92), stSignMat);
    stCitySign.position.set(0, 4.75, -2.92);
    stCitySign.rotation.y = Math.PI;

    const kiosk = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 2.4), getPBRMat('stKiosk', 0x334155, 0.6, 0.2));
    kiosk.position.set(-5.5, 1.85, -1.4);
    kiosk.castShadow = true;
    addRotatedStationCollider(st.x, st.z, st.rotY, -5.5, -1.4, 2.2, 1.3, 'station_kiosk');

    // Warm overhead station canopy fluorescent light panels + glowing kiosk ticket window!
    const stLampMat = getPBRMat('stationLamp', 0xfffbeb, 0.2, 0.05, 0xfef08a, 0.3);
    const kioskWindow = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.05, 0.14), getPBRMat('kioskWin', 0xfef9c3, 0.15, 0.1, 0xfde68a, 0.3));
    kioskWindow.position.set(-5.5, 2.15, -0.16);
    for (const lx of [-5.2, 0, 5.2]) {
      const canopyLamp = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.1, 0.55), stLampMat);
      canopyLamp.position.set(lx, 4.18, -0.3);
      stGroup.add(canopyLamp);
    }

    for (const px of [-7.5, 0, 7.5]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 4.0, 8), poleMat);
      pillar.position.set(px, 2.55, -1.8);
      stGroup.add(pillar);
      addRotatedStationCollider(st.x, st.z, st.rotY, px, -1.8, 0.32, 0.32, 'station_pillar');
    }

    const stCos = Math.cos(st.rotY);
    const stSin = Math.sin(st.rotY);
    for (const bx of [1.5, 6.0]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.48, 0.9), woodMat);
      bench.position.set(bx, 0.79, -1.2);
      stGroup.add(bench);
      addRotatedStationCollider(st.x, st.z, st.rotY, bx, -1.2, 1.35, 0.52, 'station_bench');
      const bwx = st.x + bx * stCos + -1.2 * stSin;
      const bwz = st.z - bx * stSin + -1.2 * stCos;
      interactZones.push({
        id: `zone_${st.id}_bench_${bx > 3 ? 2 : 1}`,
        label: `Bangku Stasiun ${st.name} - Tekan (E) untuk Duduk`,
        type: 'park_bench',
        x: bwx,
        y: 1.03,
        z: bwz,
        seatYaw: st.rotY,
        radius: 3.2,
      });
    }

    stGroup.add(platform, step1, step2, canopy, signBar, stSignFront, stSignBack, stCitySign, kiosk, kioskWindow);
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
  targetScene.add(train.group);

  // 7b. KOTA UTAMA ELEVATED HIGH-SPEED EXPRESS RAIL STATION ("hs_core" at (-62, -88)) & BULLET TRAIN
  const hsCoreStation = EXPRESS_RAIL_STATIONS[0];
  {
    const expStGroup = new THREE.Group();
    expStGroup.position.set(hsCoreStation.x, 0, hsCoreStation.z);
    expStGroup.rotation.y = hsCoreStation.rotY;

    const expPlatMat = getPBRMat('expCorePlat', 0xe2e8f0, 0.52, 0.14);
    const expColMat = getPBRMat('expCoreCol', 0x334155, 0.45, 0.65);
    const expCanopyMat = getPBRMat('expCoreCanopy', 0x0284c7, 0.3, 0.35);
    const expAccentMat = getPBRMat('expCoreEmerald', 0x10b981, 0.3, 0.35);
    const expGlassMat = getArchGlassMat(0x7dd3fc, 0.36);
    const expLampMat = getPBRMat('stationLamp', 0xfffbeb, 0.2, 0.05, 0xfef08a, 0.3);

    // Ground lobby plaza deck (local X: -21..+14, Z: +3..+11)
    const lobbyPad = new THREE.Mesh(new THREE.BoxGeometry(35.0, 0.32, 8.2), expPlatMat);
    lobbyPad.position.set(-3.5, 0.16, 7.0);
    lobbyPad.receiveShadow = true;

    // Elevated platform deck (local X: -10..+10, Z: +2.2..+8.0, topY = 7.6)
    const elevPlat = new THREE.Mesh(new THREE.BoxGeometry(20.5, 0.52, 5.8), expPlatMat);
    elevPlat.position.set(0, hsCoreStation.platformY - 0.26, 5.1);
    elevPlat.castShadow = true;
    elevPlat.receiveShadow = true;

    const warnLine = new THREE.Mesh(
      new THREE.BoxGeometry(20.5, 0.05, 0.38),
      getPBRMat('expWarnY', 0xfacc15, 0.5, 0.1)
    );
    warnLine.position.set(0, hsCoreStation.platformY + 0.02, 2.45);

    // Structural concrete support columns under elevated platform
    for (const px of [-8.4, 0, 8.4]) {
      for (const pz of [3.2, 7.2]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.9, hsCoreStation.platformY - 0.4, 0.9), expColMat);
        col.position.set(px, (hsCoreStation.platformY - 0.4) * 0.5, pz);
        col.castShadow = true;
        expStGroup.add(col);
        colliders.push({
          minX: hsCoreStation.x + px - 0.55,
          maxX: hsCoreStation.x + px + 0.55,
          minZ: hsCoreStation.z + pz - 0.55,
          maxZ: hsCoreStation.z + pz + 0.55,
          maxY: hsCoreStation.platformY - 0.3,
          tag: 'express_station_pillar',
        });
      }
    }

    // Elevated Station Roof Canopy + Bilingual Signboards
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(21.2, 0.36, 6.4), expCanopyMat);
    canopy.position.set(0, hsCoreStation.platformY + 3.9, 5.2);
    canopy.castShadow = true;
    const canopyTrim = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.22, 0.35), expAccentMat);
    canopyTrim.position.set(0, hsCoreStation.platformY + 3.9, 2.02);

    for (const px of [-8.8, 0, 8.8]) {
      const cPost = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 3.85, 8), expColMat);
      cPost.position.set(px, hsCoreStation.platformY + 1.92, 7.6);
      expStGroup.add(cPost);
    }
    for (const lx of [-5.5, 0, 5.5]) {
      const cLamp = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.1, 0.6), expLampMat);
      cLamp.position.set(lx, hsCoreStation.platformY + 3.68, 5.2);
      expStGroup.add(cLamp);
    }

    const expSignMat = getBilingualSignMaterial(
      'exp_core_sign',
      'STASIUN KERETA CEPAT KOTA UTAMA',
      'METROPOLITAN BULLET TRAIN HUB',
      '#0284c7',
      'KONEKSI KOTA METROPOLITAN',
      'HIGH-SPEED EXPRESS LINE'
    );
    const signTrackFace = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 1.05), expSignMat);
    signTrackFace.position.set(0, hsCoreStation.platformY + 4.55, 2.1);
    const signStreetFace = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 1.05), expSignMat);
    signStreetFace.position.set(0, hsCoreStation.platformY + 4.55, 8.35);
    const signGroundGate = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.0), expSignMat);
    signGroundGate.position.set(-10.0, 3.5, 8.2);

    // Accessible Staircase Ramp on West wing (local X: -20.5..-10.0, Z: 4.2..7.4)
    const expSteps = 22;
    for (let si = 0; si < expSteps; si++) {
      const t = (si + 0.5) / expSteps;
      const sx = THREE.MathUtils.lerp(-20.5, -10.0, t);
      const sy = THREE.MathUtils.lerp(0.16, hsCoreStation.platformY, t);
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.24, 3.1), expPlatMat);
      step.position.set(sx, sy - 0.12, 5.8);
      expStGroup.add(step);
    }
    for (const sz of [4.15, 7.45]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.14, 0.14), expAccentMat);
      rail.position.set(-15.25, (0.16 + hsCoreStation.platformY) * 0.5 + 0.95, sz);
      rail.rotation.z = Math.atan2(hsCoreStation.platformY - 0.16, 10.5);
      expStGroup.add(rail);
    }

    // High-Speed Glass Elevator Tower on East end (local X: +8.5, Z: +6.8)
    const liftShaft = new THREE.Mesh(new THREE.BoxGeometry(2.4, hsCoreStation.platformY + 3.4, 2.4), expGlassMat);
    liftShaft.position.set(8.5, (hsCoreStation.platformY + 3.4) * 0.5, 6.8);
    const liftCap = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 2.6), expCanopyMat);
    liftCap.position.set(8.5, hsCoreStation.platformY + 3.45, 6.8);

    expStGroup.add(
      lobbyPad,
      elevPlat,
      warnLine,
      canopy,
      canopyTrim,
      signTrackFace,
      signStreetFace,
      signGroundGate,
      liftShaft,
      liftCap
    );
    scene.add(expStGroup);

    // Register Walkables, Lift & Express Station Interact Zone
    walkables.push(
      {
        minX: hsCoreStation.x - 21.0,
        maxX: hsCoreStation.x + 14.0,
        minZ: hsCoreStation.z + 2.9,
        maxZ: hsCoreStation.z + 11.1,
        topY: 0.16,
      },
      {
        minX: hsCoreStation.x - 10.25,
        maxX: hsCoreStation.x + 10.25,
        minZ: hsCoreStation.z + 2.2,
        maxZ: hsCoreStation.z + 8.0,
        topY: hsCoreStation.platformY,
      },
      {
        minX: hsCoreStation.x - 20.5,
        maxX: hsCoreStation.x - 10.0,
        minZ: hsCoreStation.z + 4.2,
        maxZ: hsCoreStation.z + 7.4,
        topY: hsCoreStation.platformY,
        rampAxis: 'x',
        rampStartY: 0.16,
        rampEndY: hsCoreStation.platformY,
      }
    );

    const coreLiftId = 'elev_hs_core';
    const liftX = hsCoreStation.x + 8.5;
    const liftZ = hsCoreStation.z + 9.2;
    const liftTopZ = hsCoreStation.z + 4.8;
    elevators.push({
      id: coreLiftId,
      buildingName: hsCoreStation.name,
      x: liftX,
      z: liftZ,
      floors: [
        { floorNumber: 1, label: 'Lobi Jalan · Kota Utama', y: 0.16, spawnX: liftX, spawnZ: liftZ },
        { floorNumber: 2, label: 'Peron Atas (+7.6m) · Kereta Cepat', y: hsCoreStation.platformY, spawnX: liftX, spawnZ: liftTopZ },
      ],
    });
    interactZones.push(
      {
        id: 'zone_elev_hs_core_bot',
        label: `Lift ${hsCoreStation.name} (Bawah) - Tekan (E) Naik ke Peron Kereta Cepat`,
        type: 'elevator',
        elevatorId: coreLiftId,
        x: liftX,
        y: 0.16,
        z: liftZ,
        radius: 4.5,
      },
      {
        id: 'zone_elev_hs_core_top',
        label: `Lift ${hsCoreStation.name} (Peron) - Tekan (E) Turun ke Jalan`,
        type: 'elevator',
        elevatorId: coreLiftId,
        x: liftX,
        y: hsCoreStation.platformY,
        z: liftTopZ,
        radius: 4.5,
      },
      {
        id: `zone_${hsCoreStation.id}`,
        label: `${hsCoreStation.name} - Tekan INTERAKSI (E) untuk Naik Kereta Cepat Metropolitan`,
        type: 'express_train_station',
        x: hsCoreStation.x,
        y: hsCoreStation.platformY,
        z: hsCoreStation.z + 5.1,
        radius: 12.0,
      }
    );
  }

  const expressTrain = createExpressTrainSet();
  const initExpSample = sampleExpressRailAtDist(hsCoreStation.loopDist);
  expressTrain.loco.position.set(initExpSample.x, initExpSample.y + 0.16, initExpSample.z);
  expressTrain.loco.rotation.y = initExpSample.yaw;
  expressTrain.wagons.forEach((wagon, wIdx) => {
    const ws = sampleExpressRailAtDist(hsCoreStation.loopDist - (wIdx + 1) * 12.2);
    wagon.position.set(ws.x, ws.y + 0.16, ws.z);
    wagon.rotation.y = ws.yaw;
  });
  targetScene.add(expressTrain.group);

  // 8. Core City Buildings (Architectural Towers, Balconies, Framed Windows, Enterable Landmarks & Houses)
  const archFrameMat = getPBRMat('archFrame', 0xf8fafc, 0.45, 0.12);
  const archDarkGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c192c,
    roughness: 0.06,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
  const archSeeThroughGlassMat = getArchGlassMat(0xbae6fd, 0.34);
  const archBalconyGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x93c5fd,
    roughness: 0.05,
    metalness: 0.1,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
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
    doorW = 4.6,
    numFloors = 1,
    windowStyle: 'wide' | 'small_windows' = 'wide',
    nameEn?: string
  ): THREE.Group => {
    const bGroup = new THREE.Group();
    bGroup.position.set(x, 0, z);

    const wallT = 0.6;
    const floorsCount = Math.max(1, numFloors);
    const floorH = floorsCount > 1 ? totalH / floorsCount : Math.min(totalH, 6.2);
    const doorH = 3.8;
    const floorTopOffset = 0.18;

    const wallMat = getPBRMat('enterWall', wallColor, 0.65, 0.12);
    const innerWallMat = getPBRMat('innerWall', 0xf1f5f9, 0.78, 0.05);
    const floorMat = getPBRMat('enterFloor', floorColor, 0.35, 0.12);
    const ceilingLampMat = getPBRMat('ceilLamp', 0xfef9c3, 0.2, 0.1, 0xfef08a, 1.3);
    const signMat = getPBRMat('enterSign', accentColor, 0.3, 0.2, accentColor, 0.75);

    const buildPiercedWallSegment = (
      isNS: boolean,
      centerAlong: number,
      spanLen: number,
      offsetCoord: number,
      baseY: number,
      segH: number
    ) => {
      if (spanLen <= 0.2) return;
      if (windowStyle === 'small_windows' && spanLen >= 2.2) {
        const sillH = 1.28;
        const headH = Math.max(0.65, Math.min(1.3, segH * 0.24));
        const winH = Math.max(0.8, segH - sillH - headH);
        const count = Math.max(1, Math.round(spanLen / 3.3));
        const bayW = spanLen / count;
        const winW = Math.min(1.65, bayW * 0.52);
        const pierEach = Math.max(0.28, (bayW - winW) * 0.5);

        const sill = new THREE.Mesh(
          new THREE.BoxGeometry(isNS ? spanLen : wallT, sillH, isNS ? wallT : spanLen),
          wallMat
        );
        sill.position.set(isNS ? centerAlong : offsetCoord, baseY + sillH * 0.5, isNS ? offsetCoord : centerAlong);
        sill.castShadow = true;

        const head = new THREE.Mesh(
          new THREE.BoxGeometry(isNS ? spanLen : wallT, headH, isNS ? wallT : spanLen),
          wallMat
        );
        head.position.set(isNS ? centerAlong : offsetCoord, baseY + segH - headH * 0.5, isNS ? offsetCoord : centerAlong);
        head.castShadow = true;
        bGroup.add(sill, head);

        const startAlong = centerAlong - spanLen * 0.5;
        for (let wi = 0; wi < count; wi++) {
          const bayCenter = startAlong + (wi + 0.5) * bayW;
          for (const endSign of [-1, 1]) {
            const pierPos = bayCenter + endSign * (winW * 0.5 + pierEach * 0.5);
            const pier = new THREE.Mesh(
              new THREE.BoxGeometry(isNS ? pierEach : wallT, winH, isNS ? wallT : pierEach),
              wallMat
            );
            pier.position.set(isNS ? pierPos : offsetCoord, baseY + sillH + winH * 0.5, isNS ? offsetCoord : pierPos);
            bGroup.add(pier);
          }

          const glass = new THREE.Mesh(
            new THREE.BoxGeometry(isNS ? winW : 0.1, winH, isNS ? 0.1 : winW),
            archSeeThroughGlassMat
          );
          glass.position.set(isNS ? bayCenter : offsetCoord, baseY + sillH + winH * 0.5, isNS ? offsetCoord : bayCenter);

          const sillTrim = new THREE.Mesh(
            new THREE.BoxGeometry(isNS ? winW + 0.18 : wallT + 0.14, 0.11, isNS ? wallT + 0.14 : winW + 0.18),
            archFrameMat
          );
          sillTrim.position.set(isNS ? bayCenter : offsetCoord, baseY + sillH + 0.04, isNS ? offsetCoord : bayCenter);

          const topTrim = new THREE.Mesh(
            new THREE.BoxGeometry(isNS ? winW + 0.14 : wallT + 0.1, 0.09, isNS ? wallT + 0.1 : winW + 0.14),
            archFrameMat
          );
          topTrim.position.set(isNS ? bayCenter : offsetCoord, baseY + sillH + winH - 0.03, isNS ? offsetCoord : bayCenter);

          const centerMul = new THREE.Mesh(
            new THREE.BoxGeometry(isNS ? 0.09 : wallT * 0.45, winH, isNS ? wallT * 0.45 : 0.09),
            archFrameMat
          );
          centerMul.position.set(isNS ? bayCenter : offsetCoord, baseY + sillH + winH * 0.5, isNS ? offsetCoord : bayCenter);

          bGroup.add(glass, sillTrim, topTrim, centerMul);
        }
        return;
      }

      const sillH = 1.08;
      const headH = Math.max(0.45, Math.min(1.05, segH * 0.2));
      const winH = Math.max(0.8, segH - sillH - headH);
      const colW = Math.min(0.65, spanLen * 0.14);
      const glassSpan = spanLen - colW * 2;

      const sill = new THREE.Mesh(
        new THREE.BoxGeometry(isNS ? spanLen : wallT, sillH, isNS ? wallT : spanLen),
        wallMat
      );
      sill.position.set(isNS ? centerAlong : offsetCoord, baseY + sillH * 0.5, isNS ? offsetCoord : centerAlong);
      sill.castShadow = true;

      const head = new THREE.Mesh(
        new THREE.BoxGeometry(isNS ? spanLen : wallT, headH, isNS ? wallT : spanLen),
        wallMat
      );
      head.position.set(isNS ? centerAlong : offsetCoord, baseY + segH - headH * 0.5, isNS ? offsetCoord : centerAlong);
      head.castShadow = true;
      bGroup.add(sill, head);

      for (const endSign of [-1, 1]) {
        const pillarPos = centerAlong + endSign * (spanLen * 0.5 - colW * 0.5);
        const pillar = new THREE.Mesh(
          new THREE.BoxGeometry(isNS ? colW : wallT, winH, isNS ? wallT : colW),
          wallMat
        );
        pillar.position.set(isNS ? pillarPos : offsetCoord, baseY + sillH + winH * 0.5, isNS ? offsetCoord : pillarPos);
        bGroup.add(pillar);
      }

      if (glassSpan > 0.3) {
        const glass = new THREE.Mesh(
          new THREE.BoxGeometry(isNS ? glassSpan : 0.12, winH, isNS ? 0.12 : glassSpan),
          archSeeThroughGlassMat
        );
        glass.position.set(isNS ? centerAlong : offsetCoord, baseY + sillH + winH * 0.5, isNS ? offsetCoord : centerAlong);
        bGroup.add(glass);

        const mullions = Math.max(0, Math.floor(glassSpan / 3.6) - 1);
        for (let mi = 1; mi <= mullions; mi++) {
          const mPos = centerAlong - glassSpan * 0.5 + (glassSpan * mi) / (mullions + 1);
          const mul = new THREE.Mesh(
            new THREE.BoxGeometry(isNS ? 0.14 : wallT * 0.65, winH, isNS ? wallT * 0.65 : 0.14),
            archFrameMat
          );
          mul.position.set(isNS ? mPos : offsetCoord, baseY + sillH + winH * 0.5, isNS ? offsetCoord : mPos);
          bGroup.add(mul);
        }
      }
    };

    for (let f = 0; f < floorsCount; f++) {
      const fBaseY = f * floorH;
      const fTopY = fBaseY + floorTopOffset;

      const floorMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w - wallT * 1.15, 0.24, d - wallT * 1.15),
        floorMat
      );
      floorMesh.position.y = fBaseY + floorTopOffset - 0.12;
      floorMesh.receiveShadow = true;
      bGroup.add(floorMesh);
      if (f === 0) {
        const isDoorNS = doorSide === 'north' || doorSide === 'south';
        const dCoord =
          doorSide === 'north'
            ? -d / 2 + wallT / 2
            : doorSide === 'south'
              ? d / 2 - wallT / 2
              : doorSide === 'west'
                ? -w / 2 + wallT / 2
                : w / 2 - wallT / 2;
        const thresh = new THREE.Mesh(
          new THREE.BoxGeometry(isDoorNS ? doorW - 0.08 : wallT + 0.14, 0.24, isDoorNS ? wallT + 0.14 : doorW - 0.08),
          floorMat
        );
        thresh.position.set(isDoorNS ? 0 : dCoord, fBaseY + floorTopOffset - 0.12, isDoorNS ? dCoord : 0);
        thresh.receiveShadow = true;
        bGroup.add(thresh);
      }

      walkables.push({
        minX: f === 0 ? x - w / 2 - 0.8 : x - w / 2 + 0.25,
        maxX: f === 0 ? x + w / 2 + 0.8 : x + w / 2 - 0.25,
        minZ: f === 0 ? z - d / 2 - 0.8 : z - d / 2 + 0.25,
        maxZ: f === 0 ? z + d / 2 + 0.8 : z + d / 2 - 0.25,
        topY: fTopY,
      });

      const ceilSlab = new THREE.Mesh(
        new THREE.BoxGeometry(w - wallT * 1.15, 0.3, d - wallT * 1.15),
        innerWallMat
      );
      ceilSlab.position.y = fBaseY + floorH - 0.05;
      bGroup.add(ceilSlab);

      for (const lx of [-w * 0.22, w * 0.22]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, d * 0.45), ceilingLampMat);
        panel.position.set(lx, fBaseY + floorH - 0.22, 0);
        bGroup.add(panel);
      }

      const buildFloorWall = (side: 'north' | 'south' | 'east' | 'west') => {
        const isNS = side === 'north' || side === 'south';
        const span = isNS ? w : d - wallT * 2;
        const offsetCoord =
          side === 'north'
            ? -d / 2 + wallT / 2
            : side === 'south'
              ? d / 2 - wallT / 2
              : side === 'west'
                ? -w / 2 + wallT / 2
                : w / 2 - wallT / 2;
        const outDir = side === 'north' || side === 'west' ? -1 : 1;

        if (side !== doorSide || f > 0) {
          buildPiercedWallSegment(isNS, 0, span, offsetCoord, fBaseY, floorH);
          if (f === 0) {
            if (isNS) {
              colliders.push({
                minX: x - w / 2 - 0.3,
                maxX: x + w / 2 + 0.3,
                minZ: z + offsetCoord - wallT / 2 - 0.3,
                maxZ: z + offsetCoord + wallT / 2 + 0.3,
                minY: 0,
                maxY: totalH + 0.4,
                tag: 'enterable_wall',
              });
            } else {
              colliders.push({
                minX: x + offsetCoord - wallT / 2 - 0.3,
                maxX: x + offsetCoord + wallT / 2 + 0.3,
                minZ: z - d / 2 - 0.3,
                maxZ: z + d / 2 + 0.3,
                minY: 0,
                maxY: totalH + 0.4,
                tag: 'enterable_wall',
              });
            }
          }
        } else {
          // Ground floor doorway wall split into pierced storefront glass piers + open doorway + canopy
          const pierSpan = (span - doorW) / 2;
          for (const sign of [-1, 1]) {
            const pierCenter = sign * (doorW / 2 + pierSpan / 2);
            buildPiercedWallSegment(isNS, pierCenter, pierSpan, offsetCoord, 0, floorH);

            if (isNS) {
              colliders.push({
                minX: x + pierCenter - pierSpan / 2 - 0.25,
                maxX: x + pierCenter + pierSpan / 2 + 0.25,
                minZ: z + offsetCoord - wallT / 2 - 0.25,
                maxZ: z + offsetCoord + wallT / 2 + 0.25,
                minY: 0,
                maxY: totalH + 0.4,
                tag: 'enterable_wall',
              });
            } else {
              colliders.push({
                minX: x + offsetCoord - wallT / 2 - 0.25,
                maxX: x + offsetCoord + wallT / 2 + 0.25,
                minZ: z + pierCenter - pierSpan / 2 - 0.25,
                maxZ: z + pierCenter + pierSpan / 2 + 0.25,
                minY: 0,
                maxY: totalH + 0.4,
                tag: 'enterable_wall',
              });
            }
          }

          if (floorsCount > 1) {
            // Keep upper floors solid across ground doorway span so upper floors are safely enclosed
            if (isNS) {
              colliders.push({
                minX: x - doorW / 2 - 0.15,
                maxX: x + doorW / 2 + 0.15,
                minZ: z + offsetCoord - wallT / 2 - 0.25,
                maxZ: z + offsetCoord + wallT / 2 + 0.25,
                minY: floorH - 0.35,
                maxY: totalH + 0.4,
                tag: 'enterable_wall',
              });
            } else {
              colliders.push({
                minX: x + offsetCoord - wallT / 2 - 0.25,
                maxX: x + offsetCoord + wallT / 2 + 0.25,
                minZ: z - doorW / 2 - 0.15,
                maxZ: z + doorW / 2 + 0.15,
                minY: floorH - 0.35,
                maxY: totalH + 0.4,
                tag: 'enterable_wall',
              });
            }
          }

          const lintelH = Math.max(0.5, floorH - doorH);
          const lintel = new THREE.Mesh(
            new THREE.BoxGeometry(isNS ? doorW + 0.2 : wallT, lintelH, isNS ? wallT : doorW + 0.2),
            wallMat
          );
          lintel.position.set(isNS ? 0 : offsetCoord, doorH + lintelH / 2, isNS ? offsetCoord : 0);
          bGroup.add(lintel);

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

          // Front Bilingual Identity Signboard mounted crisply on the entrance canopy fascia!
          const bAccentHex = `#${new THREE.Color(accentColor).getHexString()}`;
          const bSignW = Math.max(6.2, doorW + 2.2);
          const bSignMat = getBilingualSignMaterial(
            `bldg_${name}_${x}_${z}`,
            name,
            nameEn ?? name,
            bAccentHex
          );
          const bSignFace = new THREE.Mesh(new THREE.PlaneGeometry(bSignW, 1.05), bSignMat);
          const signY = doorH + 1.15;
          if (side === 'south') {
            bSignFace.position.set(0, signY, offsetCoord + 2.02);
          } else if (side === 'north') {
            bSignFace.position.set(0, signY, offsetCoord - 2.02);
            bSignFace.rotation.y = Math.PI;
          } else if (side === 'east') {
            bSignFace.position.set(offsetCoord + 2.02, signY, 0);
            bSignFace.rotation.y = Math.PI / 2;
          } else {
            bSignFace.position.set(offsetCoord - 2.02, signY, 0);
            bSignFace.rotation.y = -Math.PI / 2;
          }
          const bSignBack = new THREE.Mesh(
            new THREE.BoxGeometry(isNS ? bSignW + 0.2 : 0.18, 1.16, isNS ? 0.18 : bSignW + 0.2),
            getPBRMat('signBacking', 0x0f172a, 0.5, 0.4)
          );
          bSignBack.position.set(
            isNS ? 0 : offsetCoord + outDir * 1.91,
            signY,
            isNS ? offsetCoord + outDir * 1.91 : 0
          );
          bGroup.add(bSignBack, bSignFace);
        }
      };

      buildFloorWall('north');
      buildFloorWall('south');
      buildFloorWall('east');
      buildFloorWall('west');

      interiors.push({
        minX: x - w / 2 + wallT,
        maxX: x + w / 2 - wallT,
        minZ: z - d / 2 + wallT,
        maxZ: z + d / 2 - wallT,
        floorY: fBaseY,
        ceilingY: fBaseY + floorH - 0.1,
        name: floorsCount > 1 ? `${name} Lt.${f + 1}` : name,
      });
    }

    // Exterior architectural trim bands for multi-floor buildings
    if (floorsCount > 1) {
      for (let f = 1; f <= floorsCount; f++) {
        const band = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.4, 0.28, d + 0.4),
          getPBRMat('enterTrim', accentColor, 0.35, 0.35)
        );
        band.position.y = f * floorH;
        bGroup.add(band);
      }
    }

    // Roof Parapet
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.7, 0.5, d + 0.7),
      getPBRMat('roof', roofColor, 0.5, 0.3)
    );
    roof.position.y = totalH + 0.25;
    roof.castShadow = true;
    roof.receiveShadow = true;
    bGroup.add(roof);

    scene.add(bGroup);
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

    // 1. Raised Interior Tiled Floor, Front Porch Terrace, Split Ceiling (strictly inset inside outer walls — zero Z-fighting!)
    const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(w - wallT * 1.15, 0.24, d - wallT * 1.15), floorMat);
    floorMesh.position.set(0, floorTopY - 0.12, 0);
    floorMesh.receiveShadow = true;

    const doorThreshMesh = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.08, 0.24, wallT + 0.14), floorMat);
    doorThreshMesh.position.set(0, floorTopY - 0.12, d / 2 - wallT * 0.5);
    doorThreshMesh.receiveShadow = true;

    const porchMesh = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.24, 2.6), floorMat);
    porchMesh.position.set(0, floorTopY - 0.12, d / 2 + 1.32);
    porchMesh.receiveShadow = true;

    const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, 0.75), sidewalkMat);
    stepMesh.position.set(0, 0.05, d / 2 + 2.85);

    // Split ceiling inset cleanly from outer walls so no ceiling band flickers on exterior facade
    const ceilInset = wallT * 0.6;
    const ceilLeft = new THREE.Mesh(new THREE.BoxGeometry(w - 2.9 - ceilInset, 0.25, d - ceilInset * 2), archFrameMat);
    ceilLeft.position.set(-1.45 + ceilInset * 0.5, h, 0);
    const ceilBack = new THREE.Mesh(new THREE.BoxGeometry(2.9 - ceilInset, 0.25, 2.4 - ceilInset), archFrameMat);
    ceilBack.position.set(w / 2 - 1.45 - ceilInset * 0.5, h, -d / 2 + 1.2 + ceilInset * 0.5);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 2.0), ceilLampMat);
    lamp.position.set(-1.0, h - 0.15, 0);
    const porchLamp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.45), ceilLampMat);
    porchLamp.position.set(0, h - 0.18, d / 2 + 1.05);
    hGroup.add(floorMesh, doorThreshMesh, porchMesh, stepMesh, ceilLeft, ceilBack, lamp, porchLamp);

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

    // Front Terrace Twin Pillars supporting the 2nd-Floor Exterior Balcony Deck
    const balcW = w * 0.84;
    const balcD = 2.2;
    for (const px of [-balcW * 0.43, balcW * 0.43]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, h - 0.02, 8), archFrameMat);
      pillar.position.set(px, (h - 0.02) / 2, d / 2 + balcD - 0.32);
      hGroup.add(pillar);
    }

    // 2. Hollow Walls with Pierced Side Windows + Framed Open Doorway + Swung-Open Wooden Door Leaf
    const northWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, wallT), wallMat);
    northWall.position.set(0, h / 2, -d / 2 + wallT / 2);
    northWall.castShadow = true;

    // West & East Side Walls tucked cleanly between north/south walls (zero corner Z-fighting!)
    const sideEndLen = (d - wallT * 2 - 2.2) / 2;
    for (const sx of [-w / 2 + wallT / 2, w / 2 - wallT / 2]) {
      for (const zSign of [-1, 1]) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(wallT, h, sideEndLen), wallMat);
        seg.position.set(sx, h / 2, zSign * (1.1 + sideEndLen / 2));
        seg.castShadow = true;
        hGroup.add(seg);
      }
      const sSill = new THREE.Mesh(new THREE.BoxGeometry(wallT, 1.55, 2.2), wallMat);
      sSill.position.set(sx, 0.775, 0);
      const sHead = new THREE.Mesh(new THREE.BoxGeometry(wallT, h - 3.05, 2.2), wallMat);
      sHead.position.set(sx, 3.05 + (h - 3.05) / 2, 0);
      const swfBot = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.1, 0.12, 2.24), archFrameMat);
      swfBot.position.set(sx, 1.56, 0);
      const swfTop = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.08, 0.1, 2.24), archFrameMat);
      swfTop.position.set(sx, 3.04, 0);
      const swfMul = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.48, 0.1), archFrameMat);
      swfMul.position.set(sx, 2.3, 0);
      const swg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.38, 2.02), archSeeThroughGlassMat);
      swg.position.set(sx, 2.3, 0);
      hGroup.add(sSill, sHead, swfBot, swfTop, swfMul, swg);
    }

    // Front Doorway & Pierced Front Windows
    const pierSpan = (w - doorW) / 2;
    const frontWinW = 1.85;
    const pierSideSpan = (pierSpan - frontWinW) / 2;
    for (const side of [-1, 1]) {
      const pierCenter = side * (doorW / 2 + pierSpan / 2);
      for (const sub of [-1, 1]) {
        const subSeg = new THREE.Mesh(new THREE.BoxGeometry(pierSideSpan, h, wallT), wallMat);
        subSeg.position.set(pierCenter + sub * (frontWinW / 2 + pierSideSpan / 2), h / 2, d / 2 - wallT / 2);
        hGroup.add(subSeg);
      }
      const fSill = new THREE.Mesh(new THREE.BoxGeometry(frontWinW, 1.5, wallT), wallMat);
      fSill.position.set(pierCenter, 0.75, d / 2 - wallT / 2);
      const fHead = new THREE.Mesh(new THREE.BoxGeometry(frontWinW, h - 3.0, wallT), wallMat);
      fHead.position.set(pierCenter, 3.0 + (h - 3.0) / 2, d / 2 - wallT / 2);
      const wg = new THREE.Mesh(new THREE.BoxGeometry(frontWinW - 0.14, 1.36, 0.1), archSeeThroughGlassMat);
      wg.position.set(pierCenter, 2.25, d / 2 - wallT / 2);
      const ws = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 0.34), archFrameMat);
      ws.position.set(pierCenter, 1.45, d / 2 + 0.08);
      const wm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.36, 0.22), archFrameMat);
      wm.position.set(pierCenter, 2.25, d / 2 - wallT / 2);
      hGroup.add(fSill, fHead, wg, ws, wm);
    }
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
    hGroup.add(northWall, lintel, doorHeader, openDoorLeaf);

    // 4. Walkable Hollow 2nd Floor with 1 Exterior Balcony Door + 2 Transparent Framed Windows + Walkable Exterior Balcony!
    const upperH = hasUpperBalcony ? 3.2 : 3.0;
    const uDoorW = 2.3;
    const uDoorH = 2.45;
    const uBack = new THREE.Mesh(new THREE.BoxGeometry(w, upperH, wallT), wallMat);
    uBack.position.set(0, h + upperH / 2, -d / 2 + wallT / 2);
    const uWest = new THREE.Mesh(new THREE.BoxGeometry(wallT, upperH, d - wallT * 2), wallMat);
    uWest.position.set(-w / 2 + wallT / 2, h + upperH / 2, 0);
    const uEast = new THREE.Mesh(new THREE.BoxGeometry(wallT, upperH, d - wallT * 2), wallMat);
    uEast.position.set(w / 2 - wallT / 2, h + upperH / 2, 0);
    hGroup.add(uBack, uWest, uEast);

    // Floor 2 front wall: 1 center balcony door + 2 side-by-side transparent windows
    const uZFront = d / 2 - wallT / 2;
    const uPierSpan = (w - uDoorW) / 2;
    const uWinW = 1.7;
    const uPierSubSpan = (uPierSpan - uWinW) / 2;
    for (const side of [-1, 1]) {
      const uPierCenter = side * (uDoorW / 2 + uPierSpan / 2);
      for (const sub of [-1, 1]) {
        const subSeg = new THREE.Mesh(new THREE.BoxGeometry(uPierSubSpan, upperH, wallT), wallMat);
        subSeg.position.set(uPierCenter + sub * (uWinW / 2 + uPierSubSpan / 2), h + upperH / 2, uZFront);
        subSeg.castShadow = true;
        hGroup.add(subSeg);
      }
      const uSill = new THREE.Mesh(new THREE.BoxGeometry(uWinW, 0.88, wallT), wallMat);
      uSill.position.set(uPierCenter, h + 0.44, uZFront);
      const uHead = new THREE.Mesh(new THREE.BoxGeometry(uWinW, upperH - 2.26, wallT), wallMat);
      uHead.position.set(uPierCenter, h + 2.26 + (upperH - 2.26) / 2, uZFront);
      const uGlass = new THREE.Mesh(new THREE.BoxGeometry(uWinW - 0.14, 1.3, 0.1), archSeeThroughGlassMat);
      uGlass.position.set(uPierCenter, h + 1.57, uZFront);
      const uWinSill = new THREE.Mesh(new THREE.BoxGeometry(uWinW + 0.22, 0.12, 0.34), archFrameMat);
      uWinSill.position.set(uPierCenter, h + 0.9, uZFront + 0.08);
      const uWinTop = new THREE.Mesh(new THREE.BoxGeometry(uWinW + 0.16, 0.1, 0.28), archFrameMat);
      uWinTop.position.set(uPierCenter, h + 2.24, uZFront + 0.05);
      const uWinMul = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.3, 0.2), archFrameMat);
      uWinMul.position.set(uPierCenter, h + 1.57, uZFront);
      hGroup.add(uSill, uHead, uGlass, uWinSill, uWinTop, uWinMul);
    }

    const uLintel = new THREE.Mesh(new THREE.BoxGeometry(uDoorW + 0.1, upperH - uDoorH, wallT), wallMat);
    uLintel.position.set(0, h + uDoorH + (upperH - uDoorH) / 2, uZFront);
    for (const jx of [-uDoorW / 2 + 0.06, uDoorW / 2 - 0.06]) {
      const uJamb = new THREE.Mesh(new THREE.BoxGeometry(0.15, uDoorH, wallT + 0.08), woodMat);
      uJamb.position.set(jx, h + uDoorH / 2 + 0.08, uZFront);
      hGroup.add(uJamb);
    }
    const uDoorHead = new THREE.Mesh(new THREE.BoxGeometry(uDoorW + 0.18, 0.16, wallT + 0.08), woodMat);
    uDoorHead.position.set(0, h + uDoorH + 0.06, uZFront);
    const uOpenDoor = new THREE.Mesh(new THREE.BoxGeometry(1.15, uDoorH - 0.14, 0.09), woodMat);
    uOpenDoor.position.set(-uDoorW / 2 + 0.18, h + uDoorH / 2 + 0.08, uZFront - wallT * 0.5 - 0.52);
    uOpenDoor.rotation.y = Math.PI / 2.2;
    const upperLamp = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.1, 1.8), ceilLampMat);
    upperLamp.position.set(-0.6, h + upperH - 0.14, 0);
    hGroup.add(uLintel, uDoorHead, uOpenDoor, upperLamp);

    // Exterior Projecting Balcony Deck (Balkon Luar) + 3-Sided Glass Balustrade
    const balcDeck = new THREE.Mesh(new THREE.BoxGeometry(balcW, 0.24, balcD), floorMat);
    balcDeck.position.set(0, floor2TopY - 0.12, d / 2 + balcD / 2 - 0.05);
    balcDeck.castShadow = true;
    balcDeck.receiveShadow = true;
    const balcFascia = new THREE.Mesh(new THREE.BoxGeometry(balcW + 0.18, 0.2, balcD + 0.14), archFrameMat);
    balcFascia.position.set(0, floor2TopY - 0.15, d / 2 + balcD / 2 - 0.05);

    const balcFrontZ = d / 2 + balcD - 0.14;
    const balcGlass = new THREE.Mesh(new THREE.BoxGeometry(balcW - 0.2, 1.02, 0.1), archBalconyGlassMat);
    balcGlass.position.set(0, floor2TopY + 0.52, balcFrontZ);
    const balcRail = new THREE.Mesh(new THREE.BoxGeometry(balcW - 0.05, 0.08, 0.14), poleMat);
    balcRail.position.set(0, floor2TopY + 1.05, balcFrontZ);
    hGroup.add(balcDeck, balcFascia, balcGlass, balcRail);

    for (const bxSign of [-1, 1]) {
      const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.02, balcD), archBalconyGlassMat);
      sideGlass.position.set(bxSign * (balcW / 2 - 0.08), floor2TopY + 0.52, d / 2 + balcD / 2 - 0.06);
      const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, balcD + 0.06), poleMat);
      sideRail.position.set(bxSign * (balcW / 2 - 0.08), floor2TopY + 1.05, d / 2 + balcD / 2 - 0.06);
      hGroup.add(sideGlass, sideRail);
    }

    walkables.push({
      ...toWorldAABB(0, d / 2 + balcD / 2 - 0.18, balcW / 2 - 0.12, balcD / 2 + 0.22),
      topY: floor2TopY,
    });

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
    const yardTreeZ = d / 2 + 2.15;
    const yardTreeGroup = new THREE.Group();
    yardTreeGroup.position.set(yardTreeX, 0, yardTreeZ);
    yardTreeGroup.rotation.y = (x * 0.41 + z * 0.27);
    const yMainTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 2.35, 6), woodMat);
    yMainTrunk.position.set(0, 1.15, 0);
    const yForkL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.45, 5), woodMat);
    yForkL.position.set(-0.42, 2.45, 0.22);
    yForkL.rotation.set(0.28, 0, 0.48);
    const yForkR = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.4, 5), woodMat);
    yForkR.position.set(0.42, 2.5, -0.2);
    yForkR.rotation.set(-0.24, 0, -0.46);
    yardTreeGroup.add(yMainTrunk, yForkL, yForkR);

    const yardLobes = [
      { x: -0.72, y: 3.15, z: 0.38, rx: 1.05, ry: 0.62, rz: 0.95 },
      { x: 0.78, y: 3.25, z: -0.34, rx: 1.02, ry: 0.6, rz: 0.92 },
      { x: 0.05, y: 3.65, z: 0.08, rx: 1.22, ry: 0.68, rz: 1.12 },
      { x: -0.18, y: 3.05, z: -0.68, rx: 0.9, ry: 0.55, rz: 0.86 },
      { x: 0.24, y: 3.1, z: 0.72, rx: 0.88, ry: 0.54, rz: 0.85 },
    ];
    for (const lb of yardLobes) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0, 1), archLeafMat);
      m.position.set(lb.x, lb.y, lb.z);
      m.scale.set(lb.rx, lb.ry, lb.rz);
      m.rotation.set(0.15, lb.x * 2.1, lb.z * 0.22);
      m.castShadow = true;
      m.userData.foliageRole = 'solid_canopy';
      yardTreeGroup.add(m);
    }
    const ySeed = Math.abs(Math.round(x * 11 + z * 17)) + 19;
    const yardOuterGeo = buildOuterFoliageCardsGeometry(yardLobes, 5, 0.92, ySeed);
    const yardOuterMesh = new THREE.Mesh(yardOuterGeo, createOuterFoliageLeafMaterial('green'));
    yardOuterMesh.userData.foliageRole = 'outer_detail';
    yardOuterMesh.castShadow = false;

    const yardInnerGeo = buildInnerFullFoliageCardsGeometry(yardLobes, 6, 1.02, ySeed + 313);
    const yardInnerMesh = new THREE.Mesh(yardInnerGeo, createOuterFoliageLeafMaterial('green_inner'));
    yardInnerMesh.userData.foliageRole = 'full_detail';
    yardInnerMesh.castShadow = false;
    yardTreeGroup.add(yardOuterMesh, yardInnerMesh);

    const planter = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.35, 1.1), archFrameMat);
    planter.position.set(w * 0.34, 0.18, d / 2 + 2.8);
    const flowers = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 0.75), archFlowerMat);
    flowers.position.set(w * 0.34, 0.46, d / 2 + 2.8);
    hGroup.add(yardTreeGroup, planter, flowers);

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
    const uDoorMidSpan = Math.max(0.2, (doorW - uDoorW) / 2);
    const upperFrontLCol = toWorldAABB(-uDoorW / 2 - uDoorMidSpan / 2, d / 2 - wallT / 2, uDoorMidSpan / 2 + 0.1, wallT / 2 + 0.2);
    const upperFrontRCol = toWorldAABB(uDoorW / 2 + uDoorMidSpan / 2, d / 2 - wallT / 2, uDoorMidSpan / 2 + 0.1, wallT / 2 + 0.2);
    const balcFrontRailCol = toWorldAABB(0, balcFrontZ, balcW / 2 + 0.15, 0.22);
    const balcLeftRailCol = toWorldAABB(-balcW / 2 + 0.08, d / 2 + balcD / 2 - 0.06, 0.22, balcD / 2 + 0.15);
    const balcRightRailCol = toWorldAABB(balcW / 2 - 0.08, d / 2 + balcD / 2 - 0.06, 0.22, balcD / 2 + 0.15);
    const fenceLCol = toWorldAABB(-2.0 - fenceLeftSpan / 2, fenceZ, fenceLeftSpan / 2, 0.25);
    const fenceRCol = toWorldAABB(2.0 + fenceLeftSpan / 2, fenceZ, fenceLeftSpan / 2, 0.25);
    const treeCol = toWorldAABB(yardTreeX, yardTreeZ, 0.42, 0.42);
    colliders.push(
      { ...northCol, minY: 0, maxY: maxWallY, tag: 'house_wall' },
      { ...westCol, minY: 0, maxY: maxWallY, tag: 'house_wall' },
      { ...eastCol, minY: 0, maxY: maxWallY, tag: 'house_wall' },
      { ...frontLCol, minY: 0, maxY: maxWallY, tag: 'house_wall' },
      { ...frontRCol, minY: 0, maxY: maxWallY, tag: 'house_wall' },
      { ...upperFrontLCol, minY: h - 0.3, maxY: maxWallY, tag: 'house_wall' },
      { ...upperFrontRCol, minY: h - 0.3, maxY: maxWallY, tag: 'house_wall' },
      { ...balcFrontRailCol, minY: h - 0.2, maxY: h + 2.2, tag: 'house_wall' },
      { ...balcLeftRailCol, minY: h - 0.2, maxY: h + 2.2, tag: 'house_wall' },
      { ...balcRightRailCol, minY: h - 0.2, maxY: h + 2.2, tag: 'house_wall' },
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

  // --- 1. MINI LIFE GRAND MALL (3-Floor Enterable Mall with Lift & See-Through Glass Windows at -20, 20!) ---
  const mallGroup = addEnterableBuilding(
    'Mini Life Grand Mall',
    -20,
    20,
    18,
    14.4,
    18,
    0x3b82f6,
    0x1e293b,
    0x38bdf8,
    0xe2e8f0,
    'east',
    5.2,
    3,
    'wide',
    'Mini Life Grand Mall'
  );
  // Mall Interior: Central Atrium Fountain/Planter, Boutique Counters, Cafe Seating across Lt.1-Lt.3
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
  colliders.push({ minX: -23.1, maxX: -18.9, minZ: 17.9, maxZ: 22.1, minY: 0, maxY: 2.2, tag: 'interior_prop' });

  for (const bz of [-5.8, 5.8]) {
    const kiosk = new THREE.Mesh(
      new THREE.BoxGeometry(6.5, 1.3, 2.2),
      getPBRMat('mallKiosk', bz < 0 ? 0xec4899 : 0xf59e0b, 0.4, 0.2)
    );
    kiosk.position.set(-3.5, 0.83, bz);
    mallGroup.add(kiosk);
    colliders.push({ minX: -26.8, maxX: -20.2, minZ: 20 + bz - 1.2, maxZ: 20 + bz + 1.2, minY: 0, maxY: 2.2, tag: 'interior_prop' });
  }
  // Upper floor mall seating/counters on Lt.2 & Lt.3
  for (const ufY of [4.98, 9.78]) {
    const loungeDesk = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 1.0, 1.8),
      getPBRMat('mallKiosk', ufY > 7 ? 0x8b5cf6 : 0x0ea5e9, 0.4, 0.2)
    );
    loungeDesk.position.set(1.5, ufY + 0.5, -5.2);
    const cafeTable = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 2.2), woodMat);
    cafeTable.position.set(2.5, ufY + 0.4, 4.5);
    mallGroup.add(loungeDesk, cafeTable);
  }

  // Mall Panoramic Rooftop Deck + Working Lift across ALL 3 Floors + Atap Mall!
  for (const ly of [0.18, 4.98, 9.78]) {
    const mallLiftFacade = createDoubleDoorElevatorFacade(3.4, 3.2, 0.48, true);
    mallLiftFacade.position.set(-7.6, ly, 0);
    mallLiftFacade.rotation.y = Math.PI / 2;
    mallGroup.add(mallLiftFacade);
  }
  const mallRoofPent = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.4, 4.2), getPBRMat('mallRoofPent', 0x1e293b, 0.4, 0.4));
  mallRoofPent.position.set(-6.5, 16.6, 0);
  const mallRoofLiftFacade = createDoubleDoorElevatorFacade(3.0, 2.9, 0.4, true);
  mallRoofLiftFacade.position.set(-4.35, 14.9, 0);
  mallRoofLiftFacade.rotation.y = Math.PI / 2;
  const mallRoofRailN = new THREE.Mesh(new THREE.BoxGeometry(18, 1.15, 0.14), archBalconyGlassMat);
  mallRoofRailN.position.set(0, 15.48, -8.8);
  const mallRoofRailS = mallRoofRailN.clone();
  mallRoofRailS.position.z = 8.8;
  const mallRoofRailW = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 18), archBalconyGlassMat);
  mallRoofRailW.position.set(-8.8, 15.48, 0);
  const mallRoofRailE = mallRoofRailW.clone();
  mallRoofRailE.position.x = 8.8;
  mallGroup.add(mallRoofPent, mallRoofLiftFacade, mallRoofRailN, mallRoofRailS, mallRoofRailW, mallRoofRailE);
  walkables.push({ minX: -29, maxX: -11, minZ: 11, maxZ: 29, topY: 14.9 });
  colliders.push(
    { minX: -29.2, maxX: -10.8, minZ: 10.7, maxZ: 11.4, minY: 14.3, maxY: 16.9, tag: 'building_wall' },
    { minX: -29.2, maxX: -10.8, minZ: 28.6, maxZ: 29.3, minY: 14.3, maxY: 16.9, tag: 'building_wall' },
    { minX: -29.3, maxX: -28.6, minZ: 10.8, maxZ: 29.2, minY: 14.3, maxY: 16.9, tag: 'building_wall' },
    { minX: -11.4, maxX: -10.7, minZ: 10.8, maxZ: 29.2, minY: 14.3, maxY: 16.9, tag: 'building_wall' }
  );
  const mallElevator: ElevatorDef = {
    id: 'elev_grand_mall',
    buildingName: 'Mini Life Grand Mall',
    x: -26.5,
    z: 20,
    floors: [
      { floorNumber: 1, label: 'Lantai 1 · Atrium Mall', y: 0.18, spawnX: -25.4, spawnZ: 20 },
      { floorNumber: 2, label: 'Lantai 2 · Galeri & Kafe', y: 4.98, spawnX: -25.4, spawnZ: 20 },
      { floorNumber: 3, label: 'Lantai 3 · VIP Lounge & Kaca Kota', y: 9.78, spawnX: -25.4, spawnZ: 20 },
      { floorNumber: 4, label: 'Atap Mall (Rooftop 15m · Panorama 360°)', y: 14.9, spawnX: -22.5, spawnZ: 20, isRooftop: true },
    ],
  };
  elevators.push(mallElevator);
  mallElevator.floors.forEach((fl, fIdx) => {
    interactZones.push({
      id: `zone_elev_mall_${fIdx}`,
      label: `Lift Grand Mall (${fl.isRooftop ? 'Atap' : `Lt.${fl.floorNumber}`}) - Tekan (E) Pilih Lantai`,
      type: 'elevator',
      elevatorId: mallElevator.id,
      x: fl.isRooftop ? -23.5 : -26.5,
      y: fl.y,
      z: 20,
      radius: 4.8,
    });
  });

  // --- 2. SKYLINE HOTEL & APARTEMEN (Tall 5-Floor Enterable Skyscraper + Small Suite Windows + Lift!) ---
  const hotelRes = createEnterableSkyscraper({
    id: 'core_hotel',
    name: 'Skyline Hotel & Apartemen',
    nameEn: 'Skyline Hotel & Suites',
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
    windowStyle: 'grid',
  });
  scene.add(hotelRes.group);
  for (const c of hotelRes.colliders) colliders.push(c);
  for (const w of hotelRes.walkables) walkables.push(w);
  for (const room of hotelRes.interiors) interiors.push(room);
  for (const z of hotelRes.interactZones) interactZones.push(z);
  elevators.push(hotelRes.elevator);

  // --- 3. MINIMARKET 24 JAM (Relocated beside West Tunnel & Gas Station at -82, -18 so NW block is dedicated to KRL Gantung!) ---
  const marketGroup = addEnterableBuilding(
    'Minimarket 24 Jam',
    -82,
    -18,
    13,
    5.8,
    11,
    0xf8fafc,
    0x10b981,
    0x10b981,
    0xe2e8f0,
    'south',
    4.4,
    1,
    'small_windows',
    '24H Minimarket'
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
    colliders.push({ minX: -82 + sx - 0.7, maxX: -82 + sx + 0.7, minZ: -20.2, maxZ: -15.4, tag: 'interior_prop' });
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
    x: -82,
    z: -12,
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
    6.4,
    1,
    'small_windows',
    'City Auto Workshop'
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
    5.6,
    1,
    'wide',
    'Car Showroom'
  );
  const podium = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 3.5, 0.4, 18),
    getPBRMat('podium', 0xf8fafc, 0.25, 0.5, 0xa855f7, 0.25)
  );
  podium.position.set(0, 0.38, 0.5);
  // Showroom Rooftop Deck + Lift (Lt.1 <-> Atap Showroom)
  const srLift = createDoubleDoorElevatorFacade(2.9, 3.0, 0.42, true);
  srLift.position.set(-5.6, 0.18, 4.8);
  srLift.rotation.y = Math.PI;
  const srRoofPent = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.1, 2.6), getPBRMat('mallRoofPent', 0x1e293b, 0.4, 0.4));
  srRoofPent.position.set(-5.6, 8.85, 4.4);
  const srRoofLift = createDoubleDoorElevatorFacade(2.8, 2.8, 0.4, true);
  srRoofLift.position.set(-5.6, 7.3, 3.05);
  srRoofLift.rotation.y = Math.PI;
  const srRoofRailN = new THREE.Mesh(new THREE.BoxGeometry(16, 1.05, 0.12), archBalconyGlassMat);
  srRoofRailN.position.set(0, 7.82, -5.8);
  const srRoofRailS = srRoofRailN.clone();
  srRoofRailS.position.z = 5.8;
  const srRoofRailW = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 12), archBalconyGlassMat);
  srRoofRailW.position.set(-7.8, 7.82, 0);
  const srRoofRailE = srRoofRailW.clone();
  srRoofRailE.position.x = 7.8;
  showroomGroup.add(podium, srLift, srRoofPent, srRoofLift, srRoofRailN, srRoofRailS, srRoofRailW, srRoofRailE);
  walkables.push(
    {
      shape: 'circle',
      centerX: 22,
      centerZ: 56.5,
      radius: 3.5,
      minX: 18.5,
      maxX: 25.5,
      minZ: 53.0,
      maxZ: 60.0,
      topY: 0.58,
    },
    { minX: 14, maxX: 30, minZ: 50, maxZ: 62, topY: 7.3 }
  );
  colliders.push(
    { minX: 13.8, maxX: 30.2, minZ: 49.7, maxZ: 50.4, minY: 6.7, maxY: 9.0, tag: 'building_wall' },
    { minX: 13.8, maxX: 30.2, minZ: 61.6, maxZ: 62.3, minY: 6.7, maxY: 9.0, tag: 'building_wall' },
    { minX: 13.7, maxX: 14.4, minZ: 49.8, maxZ: 62.2, minY: 6.7, maxY: 9.0, tag: 'building_wall' },
    { minX: 29.6, maxX: 30.3, minZ: 49.8, maxZ: 62.2, minY: 6.7, maxY: 9.0, tag: 'building_wall' }
  );
  const showroomElevator: ElevatorDef = {
    id: 'elev_showroom',
    buildingName: 'Showroom Kendaraan',
    x: 16.4,
    z: 60.2,
    floors: [
      { floorNumber: 1, label: 'Lantai 1 · Galeri Mobil', y: 0.18, spawnX: 16.4, spawnZ: 58.6 },
      { floorNumber: 2, label: 'Atap Showroom (Panorama Kota)', y: 7.3, spawnX: 18.5, spawnZ: 58.0, isRooftop: true },
    ],
  };
  elevators.push(showroomElevator);
  showroomElevator.floors.forEach((fl, idx) => {
    interactZones.push({
      id: `zone_elev_showroom_${idx}`,
      label: `Lift Showroom (${fl.isRooftop ? 'Atap' : 'Lt.1'}) - Tekan (E) Naik/Turun`,
      type: 'elevator',
      elevatorId: showroomElevator.id,
      x: fl.spawnX,
      y: fl.y,
      z: fl.spawnZ,
      radius: 4.5,
    });
  });

  interactZones.push({
    id: 'zone_car_shop',
    label: 'Showroom Kendaraan - Tekan INTERAKSI (E) Buka Toko & Spawn Mobil',
    type: 'car_shop',
    x: 22,
    z: 49,
    radius: 8.0,
  });

  // --- 6. MENARA SKYLINE PUSAT (Tall 6-Floor Enterable Skyscraper + Panoramic Glass + Lift!) ---
  const skylineTowerRes = createEnterableSkyscraper({
    id: 'core_skyline_tower',
    name: 'Menara Skyline Pusat',
    nameEn: 'Central Skyline Tower',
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
    windowStyle: 'panoramic',
  });
  scene.add(skylineTowerRes.group);
  for (const c of skylineTowerRes.colliders) colliders.push(c);
  for (const w of skylineTowerRes.walkables) walkables.push(w);
  for (const room of skylineTowerRes.interiors) interiors.push(room);
  for (const z of skylineTowerRes.interactZones) interactZones.push(z);
  elevators.push(skylineTowerRes.elevator);

  // Pom Bensin / Gas Station (at -58, -18) + Bilingual Front/Side Signboards
  const gasCanopy = new THREE.Mesh(
    new THREE.BoxGeometry(11, 0.5, 14),
    getPBRMat('gasRoof', 0xef4444, 0.3, 0.4, 0xef4444, 0.25)
  );
  gasCanopy.position.set(-58, 5.2, -18);
  gasCanopy.castShadow = true;
  scene.add(gasCanopy);
  const gasLampMat = getPBRMat('gasLamp', 0xfffbeb, 0.15, 0.05, 0xfef08a, 0.35);
  for (const gz of [-21.5, -14.5]) {
    const gasLamp = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.1, 1.15), gasLampMat);
    gasLamp.position.set(-58, 4.92, gz);
    scene.add(gasLamp);
  }
  const gasSignMat = getBilingualSignMaterial('sign_gas_station', 'POM BENSIN 24 JAM', '24H GAS STATION', '#dc2626', 'ISI BAHAN BAKAR', 'FUEL STATION');
  const gasSignSouth = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 1.15), gasSignMat);
  gasSignSouth.position.set(-58, 5.95, -10.95);
  const gasSignEast = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.15), gasSignMat);
  gasSignEast.position.set(-52.45, 5.95, -18);
  gasSignEast.rotation.y = Math.PI / 2;
  scene.add(gasSignSouth, gasSignEast);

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
    label: 'Pom Bensin Pertamina Mini - Tekan INTERAKSI (E) Isi Bensin (25$T)',
    type: 'gas_station',
    x: -55,
    z: -18,
    radius: 7.5,
  });

  // --- 7. GEDUNG PERKANTORAN & APARTEMEN BARAT (4-Floor Enterable Skyscraper + Slim Vertical Windows + Lift at -62, -57) ---
  const westOfficeRes = createEnterableSkyscraper({
    id: 'core_west_office',
    name: 'Gedung Bisnis Barat',
    nameEn: 'West Business Tower',
    x: -62,
    y: 0,
    z: -57,
    rotY: 0,
    width: 16,
    depth: 12,
    numFloors: 4,
    floorHeight: 4.5,
    bodyColor: 0x0f766e,
    accentColor: 0x22d3ee,
    windowStyle: 'tall_narrow',
  });
  scene.add(westOfficeRes.group);
  for (const c of westOfficeRes.colliders) colliders.push(c);
  for (const w of westOfficeRes.walkables) walkables.push(w);
  for (const room of westOfficeRes.interiors) interiors.push(room);
  for (const z of westOfficeRes.interactZones) interactZones.push(z);
  elevators.push(westOfficeRes.elevator);

  // Pasar Ikan / Fish Market near Lake (Enterable 2-Floor + Small Transparent Windows + Rooftop Deck with Lift at 58, 52!)
  const fishMarketGroup = addEnterableBuilding(
    'Pasar Ikan Segar',
    58,
    52,
    12,
    9.2,
    10,
    0x06b6d4,
    0x0f172a,
    0x38bdf8,
    0xe0f2fe,
    'north',
    4.4,
    2,
    'small_windows',
    'Fresh Fish Market'
  );
  const fishCounter = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 1.1, 1.6),
    getPBRMat('fishCounter', 0x0284c7, 0.35, 0.2)
  );
  fishCounter.position.set(0, 0.73, 3.2);
  const fmLiftPanel = createDoubleDoorElevatorFacade(2.9, 3.0, 0.42, true);
  fmLiftPanel.position.set(-4.2, 0.18, 3.8);
  fmLiftPanel.rotation.y = Math.PI;
  const fmLiftPanel2 = createDoubleDoorElevatorFacade(2.9, 3.0, 0.42, true);
  fmLiftPanel2.position.set(-4.2, 4.78, 3.8);
  fmLiftPanel2.rotation.y = Math.PI;
  const fmRoofPent = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.1, 2.2), getPBRMat('mallRoofPent', 0x1e293b, 0.4, 0.4));
  fmRoofPent.position.set(-4.2, 11.25, 3.6);
  const fmRoofLift = createDoubleDoorElevatorFacade(2.7, 2.8, 0.4, true);
  fmRoofLift.position.set(-4.2, 9.7, 2.45);
  fmRoofLift.rotation.y = Math.PI;
  const fmRoofRailN = new THREE.Mesh(new THREE.BoxGeometry(12, 1.05, 0.12), archBalconyGlassMat);
  fmRoofRailN.position.set(0, 10.22, -4.8);
  const fmRoofRailS = fmRoofRailN.clone();
  fmRoofRailS.position.z = 4.8;
  const fmRoofRailW = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 10), archBalconyGlassMat);
  fmRoofRailW.position.set(-5.8, 10.22, 0);
  const fmRoofRailE = fmRoofRailW.clone();
  fmRoofRailE.position.x = 5.8;
  fishMarketGroup.add(
    fishCounter,
    fmLiftPanel,
    fmLiftPanel2,
    fmRoofPent,
    fmRoofLift,
    fmRoofRailN,
    fmRoofRailS,
    fmRoofRailW,
    fmRoofRailE
  );
  walkables.push({ minX: 52, maxX: 64, minZ: 47, maxZ: 57, topY: 9.7 });
  colliders.push(
    { minX: 51.8, maxX: 64.2, minZ: 46.7, maxZ: 47.4, minY: 9.1, maxY: 11.4, tag: 'building_wall' },
    { minX: 51.8, maxX: 64.2, minZ: 56.6, maxZ: 57.3, minY: 9.1, maxY: 11.4, tag: 'building_wall' },
    { minX: 51.7, maxX: 52.4, minZ: 46.8, maxZ: 57.2, minY: 9.1, maxY: 11.4, tag: 'building_wall' },
    { minX: 63.6, maxX: 64.3, minZ: 46.8, maxZ: 57.2, minY: 9.1, maxY: 11.4, tag: 'building_wall' }
  );
  const fishElevator: ElevatorDef = {
    id: 'elev_pasar_ikan',
    buildingName: 'Pasar Ikan Segar',
    x: 53.8,
    z: 55.2,
    floors: [
      { floorNumber: 1, label: 'Lantai 1 · Pasar Seafood', y: 0.18, spawnX: 53.8, spawnZ: 53.6 },
      { floorNumber: 2, label: 'Lantai 2 · Resto & Jendela Danau', y: 4.78, spawnX: 53.8, spawnZ: 53.6 },
      { floorNumber: 3, label: 'Atap Pasar Ikan (Pemandangan Danau)', y: 9.7, spawnX: 55.5, spawnZ: 53.6, isRooftop: true },
    ],
  };
  elevators.push(fishElevator);
  fishElevator.floors.forEach((fl, idx) => {
    interactZones.push({
      id: `zone_elev_fish_${idx}`,
      label: `Lift Pasar Ikan (${fl.isRooftop ? 'Atap' : `Lt.${fl.floorNumber}`}) - Tekan (E) Naik/Turun`,
      type: 'elevator',
      elevatorId: fishElevator.id,
      x: fl.spawnX,
      y: fl.y,
      z: fl.spawnZ,
      radius: 4.4,
    });
  });
  interactZones.push({
    id: 'zone_fish_market',
    label: 'Pasar Ikan Segar #1 [K0] - Tekan (E) Jual Ikan & Daftar Harga',
    type: 'fish_market',
    x: 58,
    z: 47,
    radius: 8.5,
  });

  // 2nd Core City Fish Market Stall (Pasar Ikan Barat [K0] at -62, 90)
  const westFishStall = createFishMarketStallGroup('Pasar Ikan Barat K0', 0x0d9488);
  westFishStall.position.set(-62, 0, 90);
  scene.add(westFishStall);
  walkables.push({ minX: -66.8, maxX: -57.2, minZ: 86.1, maxZ: 95.4, topY: 0.22 });
  colliders.push({ minX: -66.5, maxX: -57.5, minZ: 86.4, maxZ: 92.8, tag: 'fish_market_stall' });
  interactZones.push({
    id: 'zone_fish_market_west',
    label: 'Pasar Ikan Barat #2 [K0] - Tekan (E) Jual Ikan & Daftar Harga',
    type: 'fish_market',
    x: -62,
    y: 0.22,
    z: 94.6,
    radius: 8.0,
  });

  // Compact Helipad Kota Utama (Lapangan Helikopter 16m x 16m at x=-86, z=62)
  const helipadGroup = createHelipadGroup();
  helipadGroup.position.set(-86, 0, 62);
  scene.add(helipadGroup);
  walkables.push({ minX: -94.2, maxX: -77.8, minZ: 53.8, maxZ: 70.2, topY: 0.2 });
  // Compact colliders only for windsock pole & east signboard (pad itself stays open & walkable)
  colliders.push({ minX: -93.8, maxX: -92.9, minZ: 54.2, maxZ: 55.1, tag: 'helipad_windsock' });
  colliders.push({ minX: -78.5, maxX: -77.8, minZ: 65.1, maxZ: 67.7, tag: 'helipad_sign' });
  interactZones.push({
    id: 'zone_helipad',
    label: 'Helipad Kota Utama - Tekan (E) Buka Garasi / Panggil Helikopter',
    type: 'car_shop',
    x: -78.4,
    y: 0.2,
    z: 62,
    radius: 5.2,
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
    propKind: 'ice_cream' | 'coffee' | 'bakso' | 'souvenir' | 'agri_supply'
  ) => {
    const shopGroup = createRetailShopGroup(shopId, title, wallColor, awningColor, accentColor, propKind);
    shopGroup.position.set(x, 0, z);
    const rotY = facing === 'west' ? -Math.PI / 2 : Math.PI / 2;
    shopGroup.rotation.y = rotY;
    scene.add(shopGroup);

    const w = 9.2;
    const d = 7.4;
    const frontPadX = facing === 'west' ? x - 1.8 : x + 1.8;
    walkables.push({
      minX: frontPadX - 4.4,
      maxX: frontPadX + 4.4,
      minZ: z - 5.2,
      maxZ: z + 5.2,
      topY: 0.22,
    });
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
      label:
        shopId === 'agri_supply'
          ? `${title} - Tekan (E) Beli Pupuk & Bibit Pertanian`
          : `${title} - Tekan (E) untuk Belanja & Beli Jajanan`,
      type: 'retail_shop',
      shopId,
      x: x + frontOffsetX,
      y: 0.22,
      z,
      radius: 7.5,
    });
  };

  addRetailShop('ice_cream', 'Kedai Es Krim Gelato Ceria', 17, 86, 'west', 0xfce7f3, 0xec4899, 0xf472b6, 'ice_cream');
  addRetailShop('cafe_bakery', 'Kafe Kopi Senja & Bakery', -17, 86, 'east', 0xfef3c7, 0x92400e, 0xf59e0b, 'coffee');
  addRetailShop('bakso_noodle', 'Warung Bakso & Mie Juara', 56, -20, 'west', 0xffedd5, 0xdc2626, 0xf97316, 'bakso');
  addRetailShop('souvenir_snack', 'Toko Suvenir & Jajanan Taman', 56, 18, 'west', 0xede9fe, 0x7c3aed, 0x22d3ee, 'souvenir');
  addRetailShop('agri_supply', 'Toko Pupuk & Bibit Tani [K0]', -16, -20, 'east', 0xecfdf5, 0x15803d, 0x65a30d, 'agri_supply');

  // --- 8b-2. GUDANG HASIL TANI UTAMA [K0] (Core Agricultural Warehouse at -86, 25) ---
  const coreWarehouseGroup = createAgriWarehouseGroup('core_warehouse', 'Gudang Hasil Tani Utama [K0]', '#d97706');
  coreWarehouseGroup.position.set(-86, 0, 25);
  scene.add(coreWarehouseGroup);
  walkables.push({
    minX: -96.5,
    maxX: -75.5,
    minZ: 16.8,
    maxZ: 35.5,
    topY: 0.24,
  });
  colliders.push(
    { minX: -95.2, maxX: -76.8, minZ: 17.7, maxZ: 18.6, minY: 0, maxY: 7.2, tag: 'warehouse' },
    { minX: -95.2, maxX: -94.4, minZ: 17.7, maxZ: 32.2, minY: 0, maxY: 7.2, tag: 'warehouse' },
    { minX: -77.6, maxX: -76.8, minZ: 17.7, maxZ: 32.2, minY: 0, maxY: 7.2, tag: 'warehouse' }
  );
  interactZones.push({
    id: 'zone_warehouse_core',
    label: 'Gudang Hasil Tani Utama [K0] - Tekan (E) Kirim Panen / Cek Gudang',
    type: 'warehouse',
    x: -86,
    y: 0.24,
    z: 33,
    radius: 8.5,
  });

  // =========================================================================
  // 8c. TAMAN WAHANA REKREASI (Bianglala, Komidi Putar, Ayunan & Kora-Kora!)
  // =========================================================================
  const parkOriginX = 73;
  const parkOriginZ = 78;
  const parkPlaza = new THREE.Mesh(
    new THREE.BoxGeometry(42, 0.24, 34),
    getPBRMat('parkPlazaTile', 0xfde68a, 0.72, 0.05)
  );
  parkPlaza.position.set(parkOriginX, 0.12, parkOriginZ + 1.5);
  parkPlaza.receiveShadow = true;
  scene.add(parkPlaza);

  // Taman Wahana Entrance Archway Signboard (Bilingual ID / EN) facing west road
  const parkArchPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 4.6, 8), poleMat);
  parkArchPostL.position.set(parkOriginX - 20.4, 2.3, parkOriginZ - 4.2);
  const parkArchPostR = parkArchPostL.clone();
  parkArchPostR.position.z = parkOriginZ + 4.2;
  const parkSignMat = getBilingualSignMaterial('sign_amusement_core', 'TAMAN WAHANA REKREASI', 'AMUSEMENT PARK', '#db2777', 'BIANGLALA · KOMIDI PUTAR', 'FERRIS WHEEL · CAROUSEL');
  const parkArchBoard = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.35, 8.8), getPBRMat('parkArchBack', 0x1e293b, 0.5, 0.3));
  parkArchBoard.position.set(parkOriginX - 20.4, 4.85, parkOriginZ);
  const parkArchFaceW = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 1.2), parkSignMat);
  parkArchFaceW.position.set(parkOriginX - 20.58, 4.85, parkOriginZ);
  parkArchFaceW.rotation.y = -Math.PI / 2;
  const parkArchFaceE = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 1.2), parkSignMat);
  parkArchFaceE.position.set(parkOriginX - 20.22, 4.85, parkOriginZ);
  parkArchFaceE.rotation.y = Math.PI / 2;
  scene.add(parkArchPostL, parkArchPostR, parkArchBoard, parkArchFaceW, parkArchFaceE);

  // Colorful carnival marquee bulbs along the Taman Wahana West Entrance Archway
  const parkArchBulbGeo = new THREE.SphereGeometry(0.2, 6, 6);
  for (let b = 0; b < 9; b++) {
    const bz = parkOriginZ - 4.0 + b * 1.0;
    const bulbTop = new THREE.Mesh(parkArchBulbGeo, getAmusementColorMat(b));
    bulbTop.position.set(parkOriginX - 20.4, 5.66, bz);
    scene.add(bulbTop);
  }
  colliders.push(
    {
      minX: parkOriginX - 20.85,
      maxX: parkOriginX - 19.95,
      minZ: parkOriginZ - 4.65,
      maxZ: parkOriginZ - 3.75,
      minY: 0,
      maxY: 5.2,
      tag: 'park_arch_post',
    },
    {
      minX: parkOriginX - 20.85,
      maxX: parkOriginX - 19.95,
      minZ: parkOriginZ + 3.75,
      maxZ: parkOriginZ + 4.65,
      minY: 0,
      maxY: 5.2,
      tag: 'park_arch_post',
    }
  );

  const amusementParkRes = createAmusementParkRides(parkOriginX, parkOriginZ, 0);
  scene.add(amusementParkRes.group);

  // Register walkable surfaces across Park Plaza, Ferris Boarding Deck, and circular Komidi Putar Deck
  walkables.push(
    { minX: parkOriginX - 21.0, maxX: parkOriginX + 21.0, minZ: parkOriginZ - 15.5, maxZ: parkOriginZ + 18.5, topY: 0.24 },
    { minX: parkOriginX + 6.25, maxX: parkOriginX + 15.75, minZ: parkOriginZ - 5.1, maxZ: parkOriginZ + 3.1, topY: 0.55 },
    {
      shape: 'circle',
      centerX: parkOriginX - 11,
      centerZ: parkOriginZ - 5,
      radius: 6.7,
      minX: parkOriginX - 17.7,
      maxX: parkOriginX - 4.3,
      minZ: parkOriginZ - 11.7,
      maxZ: parkOriginZ + 1.7,
      topY: 0.65,
    },
    {
      shape: 'circle',
      centerX: parkOriginX - 11,
      centerZ: parkOriginZ - 5,
      radius: 5.95,
      minX: parkOriginX - 17.0,
      maxX: parkOriginX - 5.0,
      minZ: parkOriginZ - 11.0,
      maxZ: parkOriginZ + 1.0,
      topY: 0.81,
    },
    ...getGiantSlideWalkables(parkOriginX, parkOriginZ, 0)
  );

  // Colliders for major ride supports (Carousel shrunk to central gold pillar so players step cleanly onto deck!)
  colliders.push(
    { minX: parkOriginX + 7.5, maxX: parkOriginX + 14.5, minZ: parkOriginZ - 7.0, maxZ: parkOriginZ - 1.5, tag: 'ride_ferris' },
    { minX: parkOriginX - 12.5, maxX: parkOriginX - 9.5, minZ: parkOriginZ - 6.5, maxZ: parkOriginZ - 3.5, tag: 'ride_carousel' },
    { minX: parkOriginX - 2.5, maxX: parkOriginX + 4.5, minZ: parkOriginZ + 7.2, maxZ: parkOriginZ + 12.8, tag: 'ride_kora' }
  );

  interactZones.push(
    {
      id: 'zone_ferris_wheel',
      label: 'Bianglala Raksasa Taman Wahana - Tekan (E) untuk Naik Wahana',
      type: 'ferris_wheel',
      x: parkOriginX + 11,
      y: 0.24,
      z: parkOriginZ + 3.5,
      radius: 8.5,
    },
    {
      id: 'zone_carousel_core',
      label: 'Komidi Putar Taman Wahana - Tekan (E) untuk Naik Kuda',
      type: 'carousel',
      x: parkOriginX - 11,
      y: 0.81,
      z: parkOriginZ - 5,
      radius: 7.8,
    },
    {
      id: 'zone_swing_core',
      label: 'Ayunan Taman Wahana - Tekan (E) untuk Naik Ayunan',
      type: 'swing',
      x: parkOriginX - 11,
      y: 0.24,
      z: parkOriginZ + 9,
      radius: 5.5,
    },
    {
      id: 'zone_kora_core',
      label: 'Kapal Kora-Kora Taman Wahana - Tekan (E) untuk Naik Kapal',
      type: 'pirate_ship',
      x: parkOriginX + 1,
      y: 0.24,
      z: parkOriginZ + 10,
      radius: 6.5,
    },
    {
      id: 'zone_giant_slide_core',
      label: 'Perosotan Raksasa Berliku - Tekan (E) Meluncur ke Bawah!',
      type: 'giant_slide',
      x: amusementParkRes.anim.slideTopWorld.x,
      y: amusementParkRes.anim.slideTopWorld.y,
      z: amusementParkRes.anim.slideTopWorld.z,
      radius: 3.8,
    }
  );

  // =========================================================================
  // 8c-2. ARENA SKATEBOARD & LINTASAN HALF-PIPE LETER U (GRATIS PINJAM PAPAN)
  // =========================================================================
  const skateparkRes = createSkateparkArenaGroup(SKATEPARK_ORIGIN.x, SKATEPARK_ORIGIN.z, 0);
  scene.add(skateparkRes.group);
  walkables.push(...getSkateparkWalkables(SKATEPARK_ORIGIN.x, SKATEPARK_ORIGIN.z, 0));

  // Slim colliders only for the rental rack frame and entrance arch pillars (ramp & stairs stay 100% open)
  colliders.push(
    {
      minX: skateparkRes.rackWorldPos.x + 0.15,
      maxX: skateparkRes.rackWorldPos.x + 0.7,
      minZ: skateparkRes.rackWorldPos.z - 1.65,
      maxZ: skateparkRes.rackWorldPos.z + 1.65,
      minY: 0,
      maxY: 3.1,
      tag: 'skate_rack_back',
    },
    {
      minX: SKATEPARK_ORIGIN.x + 10.2,
      maxX: SKATEPARK_ORIGIN.x + 10.9,
      minZ: SKATEPARK_ORIGIN.z + 0.55,
      maxZ: SKATEPARK_ORIGIN.z + 1.25,
      minY: 0,
      maxY: 4.8,
      tag: 'skate_arch_post',
    },
    {
      minX: SKATEPARK_ORIGIN.x + 10.2,
      maxX: SKATEPARK_ORIGIN.x + 10.9,
      minZ: SKATEPARK_ORIGIN.z + 5.35,
      maxZ: SKATEPARK_ORIGIN.z + 6.05,
      minY: 0,
      maxY: 4.8,
      tag: 'skate_arch_post',
    }
  );

  interactZones.push(
    {
      id: 'zone_skateboard_rack',
      label: 'Rak Pinjam Skateboard Gratis - Tekan (E) Pinjam Papan Seluncur',
      type: 'skateboard_rack',
      x: skateparkRes.rackWorldPos.x,
      y: skateparkRes.rackWorldPos.y,
      z: skateparkRes.rackWorldPos.z,
      radius: 5.5,
    },
    {
      id: 'zone_halfpipe_ramp',
      label: 'Lintasan Half-Pipe Leter U - Tekan (E) Main Terjun & Naik Bolak-Balik!',
      type: 'halfpipe_ramp',
      x: skateparkRes.halfPipeDef.centerX,
      y: skateparkRes.halfPipeDef.baseY,
      z: skateparkRes.halfPipeDef.centerZ,
      radius: 8.2,
    }
  );

  // Suburban Houses (All Enterable with Pitched Genteng Roofs, Porches, Glass Balconies, Fences & Trees!)
  const houseConfigs: { x: number; z: number; wall: number; roof: number; doorSide: 'east' | 'south'; balcony: boolean }[] = [
    { x: -62, z: 20, wall: 0xfef3c7, roof: 0xb91c1c, doorSide: 'east', balcony: true },
    { x: -62, z: 56.5, wall: 0xfde2e4, roof: 0xc2410c, doorSide: 'east', balcony: false },
    { x: -62, z: 72.5, wall: 0xd1fae5, roof: 0x334155, doorSide: 'east', balcony: true },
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

  // =========================================================================
  // 8d. RIVERSIDE FOOTBRIDGE (Z=82), BUMI PERKEMAHAN SUNGAI & TAMAN BUNGA SAKURA
  // =========================================================================
  // 1) Scenic Arched Wooden Pedestrian & Bicycle Footbridge over Sungai Lintas Kota (X: 110..162, Z: 82)
  const footbridgeGroup = new THREE.Group();
  const fbWoodMat = getPBRMat('fbWood', 0x92400e, 0.82, 0.06);
  const fbRailMat = getPBRMat('fbRail', 0x78350f, 0.78, 0.08);
  const fbSegs = 24;
  for (let i = 0; i < fbSegs; i++) {
    const x0 = 110 + (52 * i) / fbSegs;
    const x1 = 110 + (52 * (i + 1)) / fbSegs;
    const xm = (x0 + x1) * 0.5;
    const y0 = getRiverFootbridgeHeight(x0, 82);
    const y1 = getRiverFootbridgeHeight(x1, 82);
    const ym = (y0 + y1) * 0.5;
    const segLen = Math.hypot(x1 - x0, y1 - y0) + 0.14;
    const pitch = Math.atan2(y1 - y0, x1 - x0);
    const plank = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.22, 5.2), fbWoodMat);
    plank.position.set(xm, ym - 0.11, 82);
    plank.rotation.z = pitch;
    plank.castShadow = true;
    plank.receiveShadow = true;
    footbridgeGroup.add(plank);

    for (const sideZ of [79.55, 84.45]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.14, 0.16), fbRailMat);
      rail.position.set(xm, ym + 0.85, sideZ);
      rail.rotation.z = pitch;
      footbridgeGroup.add(rail);
      if (i % 2 === 0) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.92, 0.16), fbRailMat);
        post.position.set(xm, ym + 0.44, sideZ);
        footbridgeGroup.add(post);
      }
      colliders.push({
        minX: x0 - 0.06,
        maxX: x1 + 0.06,
        minZ: sideZ - 0.18,
        maxZ: sideZ + 0.18,
        minY: Math.min(y0, y1) - 0.12,
        maxY: ym + 1.02,
        tag: 'wooden_bridge_rail',
      });
    }
  }
  for (const px of [125.0, 147.0]) {
    const deckY = getRiverFootbridgeHeight(px, 82);
    const pierH = deckY + 1.1;
    for (const pz of [79.8, 84.2]) {
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, pierH, 8), fbRailMat);
      pier.position.set(px, deckY - pierH * 0.5 - 0.08, pz);
      footbridgeGroup.add(pier);
    }
  }
  scene.add(footbridgeGroup);

  // 2) Bumi Perkemahan Sungai (5 Spaced Tents with Individual Campfires & Log Seats beside the River!)
  const campGroup = new THREE.Group();
  const campPadMat = getPBRMat('campPad', 0xa8a29e, 0.92, 0.03);
  const campLogBenchMat = getPBRMat('campBenchLog', 0x7c2d12, 0.88, 0.05);

  // Entrance sign at footbridge landing (165, 76) - Bilingual ID/EN
  const campSignPost = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.0, 8), fbRailMat);
  campSignPost.position.set(164.5, 1.5, 76.2);
  const campSignBoard = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 0.96, 0.2),
    getBilingualSignMaterial('sign_camping', 'BUMI PERKEMAHAN SUNGAI', 'RIVERSIDE CAMPING AREA', '#0f766e')
  );
  campSignBoard.position.set(164.5, 2.85, 76.2);
  campSignBoard.rotation.y = -Math.PI / 2;
  campGroup.add(campSignPost, campSignBoard);

  const campSites: {
    tx: number;
    tz: number;
    rotY: number;
    fx: number;
    fz: number;
    color: number;
    trim: number;
  }[] = [
    { tx: 174, tz: 64, rotY: 0.25, fx: 177, fz: 70, color: 0xea580c, trim: 0xfef08a },
    { tx: 210, tz: 64, rotY: -0.35, fx: 207, fz: 70, color: 0x059669, trim: 0xd1fae5 },
    { tx: 192, tz: 84, rotY: 0, fx: 192, fz: 90, color: 0x0284c7, trim: 0xe0f2fe },
    { tx: 174, tz: 103, rotY: -2.75, fx: 178, fz: 97, color: 0xdc2626, trim: 0xfee2e2 },
    { tx: 211, tz: 103, rotY: 2.75, fx: 207, fz: 97, color: 0xd97706, trim: 0xfef3c7 },
  ];

  campSites.forEach((cs, csIdx) => {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.2, 0.12, 16), campPadMat);
    pad.position.set((cs.tx + cs.fx) * 0.5, 0.06, (cs.tz + cs.fz) * 0.5);
    pad.receiveShadow = true;
    campGroup.add(pad);

    const tent = createCampingTentMesh(cs.color, cs.trim);
    tent.position.set(cs.tx, 0.06, cs.tz);
    tent.rotation.y = cs.rotY;
    campGroup.add(tent);

    // Slim rotated perimeter canvas-wall colliders (left, right, back) so players can walk freely INSIDE the tent!
    const tCos = Math.cos(cs.rotY);
    const tSin = Math.sin(cs.rotY);
    const addTentWallPost = (lx: number, lz: number, rad: number) => {
      const wx = cs.tx + lx * tCos + lz * tSin;
      const wz = cs.tz - lx * tSin + lz * tCos;
      colliders.push({
        minX: wx - rad,
        maxX: wx + rad,
        minZ: wz - rad,
        maxZ: wz + rad,
        tag: 'camping_tent_wall',
      });
    };
    for (const lz of [-1.45, -0.35, 0.75]) {
      addTentWallPost(-1.92, lz, 0.26);
      addTentWallPost(1.92, lz, 0.26);
    }
    for (const lx of [-1.15, 0, 1.15]) {
      addTentWallPost(lx, -1.92, 0.34);
    }
    interiors.push({
      minX: cs.tx - 1.65,
      maxX: cs.tx + 1.65,
      minZ: cs.tz - 1.65,
      maxZ: cs.tz + 1.65,
      floorY: 0.06,
      ceilingY: 2.6,
      name: `Dalam Tenda Kemah #${csIdx + 1}`,
    });

    // Interactive Sleeping Zone inside/at each camping tent (walk inside anytime, press E to sleep)
    const tentBedX = cs.tx + Math.sin(cs.rotY) * 0.4;
    const tentBedZ = cs.tz + Math.cos(cs.rotY) * 0.4;
    interactZones.push({
      id: `zone_camp_tent_bed_${csIdx + 1}`,
      label: `Tenda Kemah #${csIdx + 1} - Tekan (E) untuk Tidur Malam -> Pagi`,
      type: 'bed',
      x: tentBedX,
      y: 0.1,
      z: tentBedZ,
      radius: 3.6,
    });

    const fireRes = createCampfireGroup();
    fireRes.group.position.set(cs.fx, 0.06, cs.fz);
    campGroup.add(fireRes.group);
    campfireFlames.push(fireRes.flameGroup);
    colliders.push({
      minX: cs.fx - 1.15,
      maxX: cs.fx + 1.15,
      minZ: cs.fz - 1.15,
      maxZ: cs.fz + 1.15,
      tag: 'campfire',
    });

    // Two interactive rustic wooden tree-log seats flanking each campfire!
    for (const side of [-1, 1]) {
      const lx = cs.fx + side * 2.35;
      const lz = cs.fz + (side > 0 ? 0.5 : -0.5);
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 2.0, 8), campLogBenchMat);
      seat.rotation.x = Math.PI / 2;
      seat.position.set(lx, 0.28, lz);
      seat.castShadow = true;
      campGroup.add(seat);

      interactZones.push({
        id: `zone_camp_log_${csIdx + 1}_${side > 0 ? 'r' : 'l'}`,
        label: `Batang Kayu Api Unggun - Tekan (E) untuk Duduk`,
        type: 'park_bench',
        x: lx,
        y: 0.53,
        z: lz,
        seatYaw: Math.atan2(cs.fx - lx, cs.fz - lz),
        radius: 2.8,
      });
    }
  });
  scene.add(campGroup);

  // 3) Taman Bunga Sakura (Half-City Lush Blossom Park with Loop Pedestrian/Bicycle Path & Interactive Benches!)
  const sakuraGroup = new THREE.Group();
  const sPathMat = getPBRMat('sakuraPath', 0xe7e5e4, 0.82, 0.04);
  const sCurbMat = getPBRMat('sakuraCurb', 0xf9a8d4, 0.65, 0.06);
  const sPetalGroundMat = getPBRMat('sakuraPetalGround', 0xfbcfe8, 0.85, 0.02);
  const sPondMat = getPBRMat('sakuraPond', 0x38bdf8, 0.2, 0.15);

  const pMinX = SAKURA_PARK_BOUNDS.minX + 12; // 168
  const pMaxX = SAKURA_PARK_BOUNDS.maxX - 12; // 266
  const pMinZ = SAKURA_PARK_BOUNDS.minZ + 12; // 132
  const pMaxZ = SAKURA_PARK_BOUNDS.maxZ - 12; // 260
  const pCenterX = (pMinX + pMaxX) * 0.5;     // 217
  const pCenterZ = (pMinZ + pMaxZ) * 0.5;     // 196
  const pathW = 4.8;

  const addParkPathStrip = (minX: number, maxX: number, minZ: number, maxZ: number) => {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.12, d + 0.8), sCurbMat);
    curb.position.set(cx, 0.06, cz);
    curb.receiveShadow = true;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d), sPathMat);
    deck.position.set(cx, 0.08, cz);
    deck.receiveShadow = true;
    sakuraGroup.add(curb, deck);
    walkables.push({ minX, maxX, minZ, maxZ, topY: 0.16 });
  };

  // Continuous non-overlapping rectangular loop path around Sakura Park + Cross Paths + Connector Spur
  addParkPathStrip(pMinX + pathW * 0.5, pMaxX - pathW * 0.5, pMinZ - pathW * 0.5, pMinZ + pathW * 0.5); // North Loop
  addParkPathStrip(pMinX + pathW * 0.5, pMaxX - pathW * 0.5, pMaxZ - pathW * 0.5, pMaxZ + pathW * 0.5); // South Loop
  addParkPathStrip(pMinX - pathW * 0.5, pMinX + pathW * 0.5, pMinZ - pathW * 0.5, pMaxZ + pathW * 0.5); // West Loop
  addParkPathStrip(pMaxX - pathW * 0.5, pMaxX + pathW * 0.5, pMinZ - pathW * 0.5, pMaxZ + pathW * 0.5); // East Loop
  addParkPathStrip(pMinX + pathW * 0.5, pCenterX - 2.0, pCenterZ - 2.0, pCenterZ + 2.0); // West-Center Promenade
  addParkPathStrip(pCenterX + 2.0, pMaxX - pathW * 0.5, pCenterZ - 2.0, pCenterZ + 2.0); // East-Center Promenade
  addParkPathStrip(pCenterX - 2.0, pCenterX + 2.0, pMinZ + pathW * 0.5, pMaxZ - pathW * 0.5); // North-South Center Promenade
  // Spur connecting Footbridge (X=162, Z=82) -> Camping Edge -> Sakura Park West Loop (X=168, Z=132)
  addParkPathStrip(160.5, pMinX - pathW * 0.5, 80.5, 134.5);

  // Central Sakura Plaza & Ornamental Koi Pond
  const centerPlaza = new THREE.Mesh(new THREE.CylinderGeometry(13.5, 14.2, 0.18, 24), sPathMat);
  centerPlaza.position.set(pCenterX, 0.09, pCenterZ);
  centerPlaza.receiveShadow = true;
  const centerRim = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.2, 0.45, 20), sCurbMat);
  centerRim.position.set(pCenterX, 0.24, pCenterZ);
  const centerPond = new THREE.Mesh(new THREE.CylinderGeometry(6.0, 6.0, 0.36, 20), sPondMat);
  centerPond.position.set(pCenterX, 0.32, pCenterZ);
  sakuraGroup.add(centerPlaza, centerRim, centerPond);
  walkables.push({
    shape: 'circle',
    centerX: pCenterX,
    centerZ: pCenterZ,
    radius: 13.5,
    minX: pCenterX - 13.5,
    maxX: pCenterX + 13.5,
    minZ: pCenterZ - 13.5,
    maxZ: pCenterZ + 13.5,
    topY: 0.18,
  });
  colliders.push({
    minX: pCenterX - 6.8,
    maxX: pCenterX + 6.8,
    minZ: pCenterZ - 6.8,
    maxZ: pCenterZ + 6.8,
    tag: 'sakura_pond',
  });

  // Entrance Signboard at NW Gate (161, 121) - Bilingual ID/EN
  const sakSignPost = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.4, 8), fbRailMat);
  sakSignPost.position.set(161, 1.7, 121.5);
  const sakSignBoard = new THREE.Mesh(
    new THREE.BoxGeometry(5.8, 1.08, 0.22),
    getBilingualSignMaterial('sign_sakura', 'TAMAN BUNGA SAKURA', 'SAKURA BLOSSOM PARK', '#db2777')
  );
  sakSignBoard.position.set(161, 3.3, 121.5);
  sakuraGroup.add(sakSignPost, sakSignBoard);

  // Lush Grove of ~84 Sakura Trees framing the entire park, walkways, quadrants & Koi Pond Plaza!
  const sakuraTreeCoords: [number, number, number][] = [];
  const isClearForSakuraTree = (tx: number, tz: number): boolean => {
    // Keep all pedestrian walkways, NW gate spur, central koi plaza, and benches unobstructed
    if (Math.abs(tz - pMinZ) < 4.5 || Math.abs(tz - pMaxZ) < 4.5) return false;
    if (Math.abs(tx - pMinX) < 4.5 || Math.abs(tx - pMaxX) < 4.5) return false;
    if (Math.abs(tz - pCenterZ) < 3.8 && tx >= pMinX - 3 && tx <= pMaxX + 3) return false;
    if (Math.abs(tx - pCenterX) < 3.8 && tz >= pMinZ - 3 && tz <= pMaxZ + 3) return false;
    if (tx >= 153 && tx <= 171 && tz >= 119 && tz <= 136) return false;
    if (Math.hypot(tx - pCenterX, tz - pCenterZ) < 15.6) return false;
    return true;
  };
  const tryAddSakura = (tx: number, tz: number, sc: number) => {
    if (!isClearForSakuraTree(tx, tz)) return;
    for (let i = 0; i < sakuraTreeCoords.length; i++) {
      if (Math.hypot(sakuraTreeCoords[i][0] - tx, sakuraTreeCoords[i][1] - tz) < 7.2) return;
    }
    sakuraTreeCoords.push([tx, tz, sc]);
  };

  // Dense outer blossom avenues along all 4 park borders
  for (let x = 173; x <= 274; x += 11) {
    tryAddSakura(x, 124, 1.02 + ((x % 4) * 0.08));
  }
  for (let x = 160; x <= 274; x += 11) {
    tryAddSakura(x, 268, 1.04 + (((x + 1) % 4) * 0.08));
  }
  for (let z = 140; z <= 256; z += 12) {
    tryAddSakura(160, z, 1.0 + ((z % 4) * 0.08));
    tryAddSakura(274, z, 1.06 + (((z + 2) % 4) * 0.08));
  }

  // Scenic Sakura canopy ring encircling the Central Koi Pond Plaza
  for (let a = 0; a < 8; a++) {
    const ang = (a / 8) * Math.PI * 2 + Math.PI / 8;
    tryAddSakura(
      pCenterX + Math.cos(ang) * 18.2,
      pCenterZ + Math.sin(ang) * 18.2,
      1.12 + (a % 2) * 0.1
    );
  }

  // Abundant blossoming Sakura groves filling all 4 interior park quadrants
  const quadrantBounds: [number, number, number, number][] = [
    [177, 209, 141, 187], // NW quadrant
    [225, 257, 141, 187], // NE quadrant
    [177, 209, 205, 251], // SW quadrant
    [225, 257, 205, 251], // SE quadrant
  ];
  quadrantBounds.forEach(([qx0, qx1, qz0, qz1], qi) => {
    for (let gx = qx0; gx <= qx1; gx += 12) {
      for (let gz = qz0; gz <= qz1; gz += 14) {
        const jx = (((gx * 7 + gz * 13 + qi * 19) % 5) - 2) * 0.9;
        const jz = (((gx * 11 + gz * 5 + qi * 23) % 5) - 2) * 0.9;
        const sc = 0.96 + (((gx + gz + qi) % 5) * 0.075);
        tryAddSakura(gx + jx, gz + jz, sc);
      }
    }
  });

  sakuraTreeCoords.forEach(([sx, sz, sc], idx) => {
    const tree = createSakuraTreeGroup(sc);
    tree.position.set(sx, 0, sz);
    tree.rotation.y = idx * 1.17;
    sakuraGroup.add(tree);

    const petalCarpet = new THREE.Mesh(new THREE.CircleGeometry(3.2 * sc, 10), sPetalGroundMat);
    petalCarpet.rotation.x = -Math.PI / 2;
    petalCarpet.position.set(sx, 0.03, sz);
    sakuraGroup.add(petalCarpet);

    colliders.push({
      minX: sx - 0.45,
      maxX: sx + 0.45,
      minZ: sz - 0.45,
      maxZ: sz + 0.45,
      tag: 'tree',
    });
  });

  // 10 Park Benches around the Loop Path & Central Plaza (all interactive via E to sit!)
  const parkBenches: { x: number; z: number; rotY: number }[] = [
    { x: 192, z: 135.6, rotY: 0 },
    { x: 242, z: 135.6, rotY: 0 },
    { x: 192, z: 256.4, rotY: Math.PI },
    { x: 242, z: 256.4, rotY: Math.PI },
    { x: 171.6, z: 172, rotY: Math.PI / 2 },
    { x: 171.6, z: 222, rotY: Math.PI / 2 },
    { x: 262.4, z: 172, rotY: -Math.PI / 2 },
    { x: 262.4, z: 222, rotY: -Math.PI / 2 },
    { x: pCenterX - 9.4, z: pCenterZ, rotY: Math.PI / 2 },
    { x: pCenterX + 9.4, z: pCenterZ, rotY: -Math.PI / 2 },
  ];
  parkBenches.forEach((b, idx) => {
    const bench = createParkBenchMesh(0xb45309);
    bench.position.set(b.x, 0.14, b.z);
    bench.rotation.y = b.rotY;
    sakuraGroup.add(bench);
    const bCos = Math.cos(b.rotY);
    const bSin = Math.sin(b.rotY);
    const bHalfX = Math.abs(1.22 * bCos) + Math.abs(0.38 * bSin);
    const bHalfZ = Math.abs(1.22 * bSin) + Math.abs(0.38 * bCos);
    colliders.push({
      minX: b.x - bHalfX,
      maxX: b.x + bHalfX,
      minZ: b.z - bHalfZ,
      maxZ: b.z + bHalfZ,
      maxY: 1.1,
      tag: 'park_bench',
    });
    interactZones.push({
      id: `zone_sakura_bench_${idx}`,
      label: 'Bangku Taman Sakura - Tekan (E) untuk Duduk Santai',
      type: 'park_bench',
      seatYaw: b.rotY,
      x: b.x,
      y: 0.77,
      z: b.z,
      radius: 3.4,
    });
  });

  scene.add(sakuraGroup);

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
  walkables.push({ minX: -97.5, maxX: -92.5, minZ: -97.5, maxZ: -92.5, topY: 1.4 });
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
  for (const sz of [-30, -10, 10, 30, 50, 70]) {
    for (const sx of [-7.5, 7.5]) {
      if (isBlockedByAnyBusStop(sx, sz)) continue;
      const lamp = new THREE.Group();
      lamp.position.set(sx, 0, sz);
      const p = new THREE.Mesh(lampPoleGeo, poleMat);
      p.position.y = 2.75;
      const headOffX = sx < 0 ? 0.3 : -0.3;
      const head = new THREE.Mesh(lampHeadGeo, bulbMat);
      head.position.set(headOffX, 5.5, 0);
      // Wide-radius volumetric light cone & soft ground pool (visible only in High graphics mode at night)
      const cone = new THREE.Mesh(lampConeGeo, lampConeMat);
      cone.position.set(headOffX, 5.4, 0);
      cone.scale.set(1.08, 5.25 / 4.9, 1.08);
      const pool = new THREE.Mesh(lampPoolGeo, lampPoolMat);
      pool.position.set(sx < 0 ? 1.1 : -1.1, 0.22, 0);
      lamp.add(p, head, cone, pool);
      scene.add(lamp);
      colliders.push({
        minX: sx - 0.44,
        maxX: sx + 0.44,
        minZ: sz - 0.44,
        maxZ: sz + 0.44,
        minY: 0,
        maxY: 5.8,
        tag: 'street_lamp',
      });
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

      const krlNameEnMap: Record<string, string> = {
        cc_central: 'Central Monorail Station',
        cc_north_city: 'North City Monorail Station',
        cc_east_city: 'East City Monorail Station',
        cc_south_lake: 'South Lake Monorail Station',
        cc_west_city: 'West City Monorail Station',
      };
      const krlSignMat = getBilingualSignMaterial(
        `krl_${t.stationId}`,
        t.stationName,
        krlNameEnMap[t.stationId] ?? t.stationName,
        '#0369a1',
        'STASIUN KRL GANTUNG',
        'SUSPENDED MONORAIL'
      );
      const signHeaderFront = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.02, 0.24), monoSteelMat);
      signHeaderFront.position.set(4.8, 4.72, 6.95);
      const signFrontFace = new THREE.Mesh(new THREE.PlaneGeometry(7.35, 0.9), krlSignMat);
      signFrontFace.position.set(4.8, 4.72, 7.09);
      const signHeaderBack = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.02, 0.24), monoSteelMat);
      signHeaderBack.position.set(4.8, 4.72, -6.95);
      const signBackFace = new THREE.Mesh(new THREE.PlaneGeometry(7.35, 0.9), krlSignMat);
      signBackFace.position.set(4.8, 4.72, -7.09);
      signBackFace.rotation.y = Math.PI;
      // Side road-facing KRL sign on +X edge of concourse roof
      const signSideFace = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 0.95), krlSignMat);
      signSideFace.position.set(8.98, 4.72, 0);
      signSideFace.rotation.y = Math.PI / 2;
      pierGroup.add(signFrontFace, signBackFace, signSideFace);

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

      // Warm overhead lights underneath BOTH the ground concourse hall & elevated KRL platform canopy!
      const krlLampMat = getPBRMat('stationLamp', 0xfffbeb, 0.2, 0.05, 0xfef08a, 0.3);
      const concourseLamp = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 10.8), krlLampMat);
      concourseLamp.position.set(4.8, 3.84, 0);
      const elevPlatLamp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 18.6), krlLampMat);
      elevPlatLamp.position.set(3.4, platY + 3.68, 0);

      for (const pz of [-8.8, 0, 8.8]) {
        const canopyPost = new THREE.Mesh(new THREE.BoxGeometry(0.26, 3.9, 0.26), monoSteelMat);
        canopyPost.position.set(5.4, platY + 1.95, pz);
        pierGroup.add(canopyPost);
      }

      pierGroup.add(
        plazaPad,
        concourseRoof,
        concourseLamp,
        signHeaderFront,
        signHeaderBack,
        glassCore,
        coreFrame,
        elevPlatform,
        safetyStripe,
        elevCanopy,
        elevPlatLamp,
        canopyGlow
      );

      const zoneX = sp.x + rightX * 4.8;
      const zoneZ = sp.z + rightZ * 4.8;
      const padCorners: [number, number][] = [
        [0.6, -7.25],
        [9.0, -7.25],
        [0.6, 7.25],
        [9.0, 7.25],
      ];
      const cosK = Math.cos(yaw);
      const sinK = Math.sin(yaw);
      let kMinX = Infinity;
      let kMaxX = -Infinity;
      let kMinZ = Infinity;
      let kMaxZ = -Infinity;
      for (const [lx, lz] of padCorners) {
        const wx = sp.x + lx * cosK + lz * sinK;
        const wz = sp.z - lx * sinK + lz * cosK;
        if (wx < kMinX) kMinX = wx;
        if (wx > kMaxX) kMaxX = wx;
        if (wz < kMinZ) kMinZ = wz;
        if (wz > kMaxZ) kMaxZ = wz;
      }
      walkables.push({
        minX: kMinX,
        maxX: kMaxX,
        minZ: kMinZ,
        maxZ: kMaxZ,
        topY: groundY + 0.3,
      });
      // Passenger waiting benches on the ground-level KRL station concourse plaza
      const krlBenchMat = getPBRMat('busBenchWood', 0xb45309, 0.68, 0.08);
      for (const bz of [-4.2, 4.2]) {
        const kBench = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.12, 2.4), krlBenchMat);
        kBench.position.set(7.6, 0.76, bz);
        const kLeg1 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.44, 0.12), monoSteelMat);
        kLeg1.position.set(7.6, 0.52, bz - 0.85);
        const kLeg2 = kLeg1.clone();
        kLeg2.position.z = bz + 0.85;
        pierGroup.add(kBench, kLeg1, kLeg2);

        const cosKB = Math.cos(yaw);
        const sinKB = Math.sin(yaw);
        const bwx = sp.x + 7.6 * cosKB + bz * sinKB;
        const bwz = sp.z - 7.6 * sinKB + bz * cosKB;
        interactZones.push({
          id: `zone_${t.stationId}_bench_${bz > 0 ? 2 : 1}`,
          label: `Bangku Stasiun ${t.stationName} - Tekan (E) untuk Duduk`,
          type: 'park_bench',
          x: bwx,
          y: groundY + 0.82,
          z: bwz,
          seatYaw: yaw - Math.PI / 2,
          radius: 3.6,
        });
      }

      interactZones.push({
        id: `zone_${t.stationId}`,
        label: `${t.stationName} - Tekan (E) untuk Naik Monorel / KRL Gantung`,
        type: 'cable_car_station',
        x: zoneX,
        y: groundY + 0.3,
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
        return (
          mask.roadDist > 11.5 &&
          mask.lakeDepth < 0.05 &&
          !getWaterSurfaceAndDepth(cx, cz).inWater &&
          !isBlockedByAnyBusStop(cx, cz)
        );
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
    targetScene.add(trainSet.group);
    monorailTrains.push(trainSet);
    monorailDists.push(d0);
  });
  const initCableSample = sampleCableCarAtDist(0);

  // Dynamic Core roots remain unmerged inside their respective chunk (animated gates, rides, campfires, water)
  const dynamicCoreRoots = new Set<THREE.Object3D>([waterMesh, amusementParkRes.group]);
  gateArms.forEach((g) => dynamicCoreRoots.add(g));
  campfireFlames.forEach((f) => dynamicCoreRoots.add(f));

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
  targetScene.add(clouds);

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

  // 9c. CORE CITY [K0] TERMINAL BUS PUSAT & HALTE BUS ANTAR-KOTA (Shelters pulled back + Indented Asphalt Bus Bays!)
  for (const dest of CORE_BUS_DESTINATIONS) {
    if (dest.cityCode !== 'K0') continue;
    const isTerm = Boolean(dest.isTerminal);
    const rotY = Math.atan2(dest.busX - dest.x, dest.busZ - dest.z);
    const hw = isTerm ? 4.6 : 2.7;
    const hd = isTerm ? 1.9 : 1.3;
    const distToBus = Math.hypot(dest.busX - dest.x, dest.busZ - dest.z);
    const bayDepth = Math.max(3.8, distToBus - hd + (isTerm ? 3.8 : 2.5));
    const stopMesh = createBusStopMesh(
      isTerm,
      isTerm ? 0x0284c7 : 0x0ea5e9,
      `[${dest.cityCode}] ${dest.name}`,
      undefined,
      bayDepth,
      0.162
    );
    stopMesh.position.set(dest.x, 0, dest.z);
    stopMesh.rotation.y = rotY;
    scene.add(stopMesh);

    const cosB = Math.cos(rotY);
    const sinB = Math.sin(rotY);
    const rxSpan = Math.abs(hw * cosB) + Math.abs(hd * sinB);
    const rzSpan = Math.abs(hw * sinB) + Math.abs(hd * cosB);
    walkables.push({
      minX: dest.x - rxSpan,
      maxX: dest.x + rxSpan,
      minZ: dest.z - rzSpan,
      maxZ: dest.z + rzSpan,
      topY: 0.18,
    });
    const bayCenterDist = hd + bayDepth * 0.5;
    const bayCx = dest.x + bayCenterDist * sinB;
    const bayCz = dest.z + bayCenterDist * cosB;
    const bayHalfW = (isTerm ? 13.4 : 10.4) * 0.5;
    const bayHalfD = bayDepth * 0.5;
    walkables.push({
      minX: bayCx - (Math.abs(bayHalfW * cosB) + Math.abs(bayHalfD * sinB)),
      maxX: bayCx + (Math.abs(bayHalfW * cosB) + Math.abs(bayHalfD * sinB)),
      minZ: bayCz - (Math.abs(bayHalfW * sinB) + Math.abs(bayHalfD * cosB)),
      maxZ: bayCz + (Math.abs(bayHalfW * sinB) + Math.abs(bayHalfD * cosB)),
      topY: 0.162,
    });
    interactZones.push({
      id: `zone_bus_${dest.id}`,
      label: `[${dest.cityCode}] ${dest.name} - Tekan (E) Mode Transport / Panggil Bus`,
      type: isTerm ? 'bus_terminal' : 'bus_stop',
      x: dest.x,
      y: 0.18,
      z: dest.z,
      radius: 8.5,
    });
    // Interactive passenger waiting bench(es) at each Halte / Terminal Bus
    const coreBenchLocalZ = -(isTerm ? 3.8 : 2.6) * 0.5 + 0.85;
    const coreBenchOffsets = isTerm ? [-2.0, 2.0] : [0];
    coreBenchOffsets.forEach((bxOff, bIdx) => {
      const bwx = dest.x + bxOff * cosB + coreBenchLocalZ * sinB;
      const bwz = dest.z - bxOff * sinB + coreBenchLocalZ * cosB;
      interactZones.push({
        id: `zone_bus_bench_${dest.id}_${bIdx}`,
        label: `Bangku Halte ${dest.name} - Tekan (E) untuk Duduk`,
        type: 'park_bench',
        x: bwx,
        y: 0.70,
        z: bwz,
        seatYaw: rotY,
        radius: 3.4,
      });
    });
  }

  // =========================================================================
  // UNDERGROUND DESCENDING DARK BOX TUNNEL (Adventure City -> Personal City)
  // Branches flush West from Western Ring Road edge (X = -111.0, Z = 72) with
  // ZERO road overlap, sloping smoothly underground into a dark rectangular box tunnel.
  // =========================================================================
  {
    const tunnelEdgeX = -111.0;
    const tunnelZ = 72;

    // Clean junction lane markings guiding drivers off Western Ring Road west edge (X = -111) into ramp
    const dashMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 });
    const guideDash = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.03, 0.24), dashMat);
    guideDash.position.set(-110.2, 0.175, tunnelZ);
    scene.add(guideDash);

    // Underground descending dark rectangular box-tunnel rotated so local -Z goes West (-X)
    const undergroundTunnel = createUndergroundBoxTunnelAssembly(
      'TEROWONGAN BAWAH TANAH',
      'MENUJU KOTA PRIBADI & KOTA PEMAIN'
    );
    undergroundTunnel.position.set(tunnelEdgeX, 0, tunnelZ);
    undergroundTunnel.rotation.y = Math.PI / 2;
    scene.add(undergroundTunnel);

    // Retaining wall colliders strictly west of Western Ring Road (maxX = -112.2, zero road protrusion)
    colliders.push(
      { minX: -158, maxX: -112.2, minZ: tunnelZ - 7.6, maxZ: tunnelZ - 6.0, maxY: 7.5 },
      { minX: -158, maxX: -112.2, minZ: tunnelZ + 6.0, maxZ: tunnelZ + 7.6, maxY: 7.5 },
      { minX: -159, maxX: -149.2, minZ: tunnelZ - 7.6, maxZ: tunnelZ + 7.6, maxY: 7.5 }
    );

    interactZones.push({
      id: 'adventure_dark_valley_tunnel',
      type: 'valley_tunnel',
      label: 'Terowongan Bawah Tanah (Pilih Kota Pribadi)',
      x: -136,
      y: -5.4,
      z: tunnelZ,
      radius: 11.5,
    });
  }

  // Partition all Adventure City static structures, trees, lamps, bridges, water, and rides into chunks
  // and register Core City colliders & walkables before streaming initial chunks so viaduct piers stay 100% obstacle-free.
  chunkManager.ingestCoreWorld(scene, dynamicCoreRoots, colliders, walkables);
  chunkManager.update(initialX, initialZ);

  let cachedChunkParksRef: AmusementParkAnimRefs[] | null = null;
  let cachedCoreParkActive = true;
  let cachedMergedParks: AmusementParkAnimRefs[] = [amusementParkRes.anim];
  const getAllActiveAmusementParks = (): AmusementParkAnimRefs[] => {
    const active = chunkManager.getActiveAmusementParks();
    const coreActive = chunkManager.isCoordInActiveChunk(parkOriginX, parkOriginZ);
    if (active !== cachedChunkParksRef || coreActive !== cachedCoreParkActive) {
      cachedChunkParksRef = active;
      cachedCoreParkActive = coreActive;
      cachedMergedParks = coreActive ? [amusementParkRes.anim, ...active] : active;
    }
    return cachedMergedParks;
  };

  let cachedChunkBusRef: BusStopDestination[] | null = null;
  let cachedMergedBusStops: BusStopDestination[] = CORE_BUS_DESTINATIONS;
  const getAllActiveBusStops = (): BusStopDestination[] => {
    const active = chunkManager.getActiveBusStops();
    if (active.length === 0) return CORE_BUS_DESTINATIONS;
    if (active !== cachedChunkBusRef) {
      cachedChunkBusRef = active;
      cachedMergedBusStops = CORE_BUS_DESTINATIONS.concat(active);
    }
    return cachedMergedBusStops;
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
    expressRailway: {
      train: expressTrain,
      trainDist: hsCoreStation.loopDist,
      dwellTimer: 1.5,
      stoppedAtStationId: hsCoreStation.id,
      trainX: initExpSample.x,
      trainY: initExpSample.y,
      trainZ: initExpSample.z,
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
    halfPipeDef: skateparkRes.halfPipeDef,
    campfireFlames,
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
    getAllActiveBusStops,
  };
}
