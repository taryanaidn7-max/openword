import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CameraMode,
  CourierJob,
  FISH_CATALOG,
  FishItem,
  GameHUDState,
  InteractZone,
  Mission,
  SaveData,
  VehicleType,
  VEHICLE_SPECS,
} from './types';
import {
  CharacterRig,
  createBlockyCharacter,
  createVehicleMesh,
  VehicleInstance,
} from './AssetBuilder';
import { buildOpenWorld, TrafficLightGroup, WorldContext } from './WorldBuilder';
import {
  RAIL_LOOP_LENGTH,
  TRAIN_STATIONS,
  getActiveRoadSegmentsNear,
  isNearProceduralLake,
  sampleNearbyRoadPoint,
  sampleRailAtDist,
} from './ChunkManager';
import {
  hydrateMissions,
  loadGameData,
  resetGameData,
  saveGameData,
  unlockVehicleInSave,
} from './SaveManager';
import { soundSystem } from './SoundSystem';

// Pre-allocated vectors for Zero-GC inside the animation loop
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _camOffset = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();

interface NPCPedestrian {
  rig: CharacterRig;
  x: number;
  z: number;
  dir: number;
  axis: 'x' | 'z';
  minBound: number;
  maxBound: number;
  speed: number;
  walkPhase: number;
  isDynamicOuter?: boolean;
}

interface NPCCar {
  vehicle: VehicleInstance;
  laneXOrZ: number;
  axis: 'x' | 'z';
  dir: 1 | -1;
  speed: number;
  minPos: number;
  maxPos: number;
  resumeCooldown: number;
  isDynamicOuter?: boolean;
  roadYaw?: number;
  retargetTimer?: number;
}

const COURIER_NODES: { label: string; x: number; z: number }[] = [
  { label: 'Minimarket 24 Jam', x: -24, z: -16 },
  { label: 'Mini Life Grand Mall', x: -10, z: 20 },
  { label: 'Skyline Hotel & Apartemen', x: 10, z: -20 },
  { label: 'Bengkel Kota', x: -22, z: 49 },
  { label: 'Stasiun Kota Utama', x: 18, z: -77 },
  { label: 'Stasiun Kota Timur', x: 328, z: -240 },
  { label: 'Stasiun Bukit Utara', x: 0, z: -548 },
  { label: 'Stasiun Lembah Barat', x: -328, z: -240 },
  { label: 'Perumahan Barat', x: -58, z: 45 },
  { label: 'Pasar Ikan Danau', x: 58, z: 45 },
];

export class GameEngine {
  private container: HTMLElement;
  private onStateUpdate: (state: GameHUDState) => void;

  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private isSoftwareGl: boolean = false;
  private frameId: number = 0;
  private disposed: boolean = false;

  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private world!: WorldContext;

  // Player, Vehicles & Train Riding
  private playerRig!: CharacterRig;
  private playerPos = new THREE.Vector3(0, 0, 14);
  private playerVelY = 0;
  private playerYaw = 0;
  private isGrounded = true;
  private walkAnimTime = 0;
  private distanceWalked = 0;

  private vehicles: VehicleInstance[] = [];
  private dynamicParkedVehicles: VehicleInstance[] = [];
  private activeVehicle: VehicleInstance | null = null;
  private inTrain = false;
  private trainSpeedBoost = false;

  // NPCs
  private pedestrians: NPCPedestrian[] = [];
  private npcCars: NPCCar[] = [];

  // Camera
  private camYaw = 0;
  private camPitch = 0.38;
  private cameraMode: CameraMode = 'third_person';

  // Input State (shared between Keyboard & Mobile Touch)
  public input = {
    forward: 0,
    right: 0,
    jump: false,
    sprint: false,
    brake: false,
  };
  private keys: Record<string, boolean> = {};

  // Simulation Timers & State
  private clock = new THREE.Clock();
  private trafficTimer = 0;
  private fishingTimer = 0;
  private notificationTimer = 0;
  private hudSyncTimer = 0;
  private outerRelocateTimer = 0;

  private saveData: SaveData;
  private missions: Mission[];
  private activeCourierJob: CourierJob | null = null;
  private courierSeed = 0;
  private hudState: GameHUDState;

  constructor(container: HTMLElement, onStateUpdate: (state: GameHUDState) => void) {
    this.container = container;
    this.onStateUpdate = onStateUpdate;
    this.saveData = loadGameData();
    this.missions = hydrateMissions(this.saveData);
    soundSystem.setEnabled(this.saveData.settings.soundEnabled);

    this.hudState = {
      started: false,
      paused: false,
      money: this.saveData.money,
      speedKmh: 0,
      fuel: 100,
      vehicleHealth: 100,
      inVehicle: false,
      inTrain: false,
      trainStationName: '',
      trainSpeedBoost: false,
      activeVehicleName: '',
      isPillion: false,
      cameraMode: 'third_person',
      timeOfDay: 10.5,
      nearbyPrompt: null,
      nearbyActionType: null,
      canEnterVehicle: false,
      canFish: false,
      fishingState: 'idle',
      lastCaughtFish: null,
      inventory: this.saveData.inventory,
      missions: this.missions,
      activeMission: this.saveData.missionsActive ? this.getFirstIncompleteMission() : null,
      missionsActive: this.saveData.missionsActive,
      courierJobActive: this.saveData.courierJobActive,
      activeCourierJob: null,
      notification: null,
      hasDeliveryPackage: this.saveData.hasDeliveryPackage,
      playerPos: { x: 0, z: 14, rot: 0 },
      trainPos: { x: 0, z: -70 },
      trainWarning: false,
      ownedVehicles: this.saveData.ownedVehicles,
      activeModal: 'none',
      dockCollapsed: false,
      webglError: null,
    };

    this.initThree();
    if (this.saveData.courierJobActive) {
      this.assignNextCourierJob(false);
    }
  }

  private getFirstIncompleteMission(): Mission | null {
    return this.missions.find((m) => !m.completed) || this.missions[this.missions.length - 1] || null;
  }

  private initThree() {
    this.isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      this.hudState.webglError =
        'WebGL tidak tersedia pada perangkat atau browser ini. Pastikan akselerasi perangkat keras (Hardware Acceleration) aktif.';
      this.emitHUD();
      return;
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.saveData.settings.graphicsQuality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7dd3fc);
    this.scene.fog = new THREE.FogExp2(0x7dd3fc, 0.0042);

    this.camera = new THREE.PerspectiveCamera(
      62,
      (this.container.clientWidth || window.innerWidth) / (this.container.clientHeight || window.innerHeight),
      0.2,
      290
    );

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3f6212, 0.75);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    this.sunLight.position.set(65, 95, 45);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.left = -95;
    this.sunLight.shadow.camera.right = 95;
    this.sunLight.shadow.camera.top = 95;
    this.sunLight.shadow.camera.bottom = -95;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 220;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.world = buildOpenWorld(this.scene);

    this.playerRig = createBlockyCharacter(0x2563eb, 0x1e293b, 0xfcd34d, true);
    this.playerRig.root.position.copy(this.playerPos);
    this.scene.add(this.playerRig.root);
    this.scene.add(this.playerRig.bobber);

    this.spawnPlayableVehicles();
    this.spawnCitySimulation();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHUD();
    this.startLoop();
  }

  private spawnPlayableVehicles() {
    const initialSpawns: { type: VehicleType; x: number; z: number; rot: number; color?: number; isOuter?: boolean }[] = [
      // Core City 4-Wheeled Cars & Box Truck
      { type: 'sedan', x: -10, z: 12, rot: 0, color: 0x2563eb },
      { type: 'sport', x: 14, z: 46, rot: Math.PI / 2, color: 0xef4444 },
      { type: 'suv', x: 48, z: 16, rot: Math.PI, color: 0x10b981 },
      { type: 'pickup', x: -28, z: -12, rot: -Math.PI / 2, color: 0xf59e0b },
      { type: 'boxtruck', x: 22, z: -12, rot: -Math.PI / 2, color: 0x0ea5e9 },

      // Core City Parked Motorbikes & Scooters
      { type: 'motorbike', x: 9.2, z: 14, rot: -0.35, color: 0x06b6d4 },
      { type: 'scooter', x: -29, z: -15, rot: 0.4, color: 0xf97316 },
      { type: 'motorbike', x: 18, z: 108, rot: -Math.PI / 2, color: 0xdc2626 },
      { type: 'scooter', x: 54, z: 42, rot: Math.PI / 2, color: 0xec4899 },

      // Parked Cars & Motorbikes at Satellite City Stations
      { type: 'sedan', x: 318, z: -226, rot: Math.PI / 2, color: 0x0ea5e9 },
      { type: 'motorbike', x: 322, z: -252, rot: 0, color: 0xf97316 },
      { type: 'suv', x: 14, z: -535, rot: 0, color: 0x22c55e },
      { type: 'scooter', x: -12, z: -536, rot: Math.PI / 2, color: 0x8b5cf6 },
      { type: 'pickup', x: -318, z: -226, rot: -Math.PI / 2, color: 0xeab308 },
      { type: 'motorbike', x: -322, z: -252, rot: 0.4, color: 0xef4444 },

      // Dynamic Outer Parked Vehicles that stream around the player in infinite districts
      { type: 'sedan', x: -220, z: -12, rot: 0, color: 0x3b82f6, isOuter: true },
      { type: 'motorbike', x: 190, z: -100, rot: 0.3, color: 0x14b8a6, isOuter: true },
      { type: 'scooter', x: 10, z: -210, rot: Math.PI, color: 0xf43f5e, isOuter: true },
      { type: 'suv', x: -195, z: 12, rot: Math.PI / 2, color: 0x10b981, isOuter: true },
      { type: 'motorbike', x: 245, z: -185, rot: -0.4, color: 0xa855f7, isOuter: true },
      { type: 'pickup', x: -245, z: -195, rot: 0, color: 0xf59e0b, isOuter: true },
      { type: 'boxtruck', x: 215, z: -105, rot: Math.PI / 2, color: 0x3b82f6, isOuter: true },

      // Coastal JetSki
      { type: 'jetski', x: 8, z: 133, rot: Math.PI, color: 0x06b6d4 },
    ];

    initialSpawns.forEach((sp, i) => {
      const v = createVehicleMesh(sp.type, sp.color, String(i), { hasNpcRider: false });
      const y = this.world.getGroundHeight(sp.x, sp.z);
      v.group.position.set(sp.x, y, sp.z);
      v.group.rotation.y = sp.rot;
      this.scene.add(v.group);
      this.vehicles.push(v);
      if (sp.isOuter) {
        this.dynamicParkedVehicles.push(v);
      }
    });
  }

  private spawnCitySimulation() {
    const shirtPalette = [0xec4899, 0x8b5cf6, 0x14b8a6, 0xf97316, 0xeab308, 0x06b6d4, 0x3b82f6, 0x22c55e];
    const corePedRoutes: { x: number; z: number; axis: 'x' | 'z'; min: number; max: number; speed?: number }[] = [
      { x: -7.2, z: -20, axis: 'z', min: -55, max: 55 },
      { x: 7.2, z: 15, axis: 'z', min: -55, max: 55 },
      { x: -47.2, z: 10, axis: 'z', min: -50, max: 50 },
      { x: 47.2, z: -10, axis: 'z', min: -50, max: 50 },
      { x: 0, z: 7.2, axis: 'x', min: -55, max: 55 },
      { x: 20, z: -7.2, axis: 'x', min: -55, max: 55 },
      { x: -15, z: 47.2, axis: 'x', min: -50, max: 50 },
      { x: 72, z: 20, axis: 'x', min: 66, max: 82 },
      { x: -24, z: 112, axis: 'x', min: -52, max: 52 },
      // Indoor NPCs strolling inside Grand Mall, Hotel Lobby & Minimarket
      { x: -17, z: 20, axis: 'z', min: 14, max: 26, speed: 1.4 },
      { x: 17, z: -20, axis: 'z', min: -26, max: -14, speed: 1.3 },
      { x: -24, z: -21, axis: 'x', min: -27, max: -21, speed: 1.1 },
      // Satellite Station Pedestrians
      { x: 326, z: -240, axis: 'z', min: -248, max: -232, speed: 1.3 },
      { x: 0, z: -546, axis: 'x', min: -8, max: 8, speed: 1.3 },
      { x: -326, z: -240, axis: 'z', min: -248, max: -232, speed: 1.3 },
    ];

    corePedRoutes.forEach((route, idx) => {
      const rig = createBlockyCharacter(shirtPalette[idx % shirtPalette.length], 0x334155, 0xfde68a, false);
      rig.root.position.set(route.x, this.world.getGroundHeight(route.x, route.z), route.z);
      this.scene.add(rig.root);
      this.pedestrians.push({
        rig,
        x: route.x,
        z: route.z,
        dir: idx % 2 === 0 ? 1 : -1,
        axis: route.axis,
        minBound: route.min,
        maxBound: route.max,
        speed: route.speed ?? 2.2 + (idx % 3) * 0.35,
        walkPhase: idx * 1.3,
      });
    });

    // Dynamic Infinite-World Pedestrians (relocate to roads/cities/villages wherever the player drives!)
    for (let i = 0; i < 14; i++) {
      const rig = createBlockyCharacter(shirtPalette[(i + 3) % shirtPalette.length], 0x334155, 0xfde68a, false);
      const startX = -190 - i * 18;
      const startZ = (i % 2 === 0 ? 6.8 : -6.8);
      rig.root.position.set(startX, this.world.getGroundHeight(startX, startZ), startZ);
      this.scene.add(rig.root);
      this.pedestrians.push({
        rig,
        x: startX,
        z: startZ,
        dir: i % 2 === 0 ? 1 : -1,
        axis: i % 3 === 0 ? 'z' : 'x',
        minBound: startX - 28,
        maxBound: startX + 28,
        speed: 2.1 + (i % 3) * 0.3,
        walkPhase: i * 0.9,
        isDynamicOuter: true,
      });
    }

    // Core City Fixed Traffic Cars
    const coreCarConfigs: {
      type: VehicleType;
      lane: number;
      axis: 'x' | 'z';
      pos: number;
      dir: 1 | -1;
      color: number;
      minPos: number;
      maxPos: number;
      speed: number;
    }[] = [
      { type: 'sedan', lane: -3.2, axis: 'z', pos: -50, dir: 1, color: 0x64748b, minPos: -108, maxPos: 108, speed: 10.5 },
      { type: 'suv', lane: 3.2, axis: 'z', pos: 50, dir: -1, color: 0x0284c7, minPos: -108, maxPos: 108, speed: 10.5 },
      { type: 'pickup', lane: -37.2, axis: 'z', pos: 30, dir: -1, color: 0xd97706, minPos: -108, maxPos: 108, speed: 10.5 },
      { type: 'boxtruck', lane: 37.2, axis: 'z', pos: -30, dir: 1, color: 0xef4444, minPos: -108, maxPos: 108, speed: 9.2 },
      { type: 'sedan', lane: 3.2, axis: 'x', pos: -55, dir: 1, color: 0x7c3aed, minPos: -108, maxPos: 108, speed: 10.5 },
    ];

    coreCarConfigs.forEach((cfg, idx) => {
      const v = createVehicleMesh(cfg.type, cfg.color, `npc_car_${idx}`, { hasNpcRider: false });
      v.driverDummy.visible = false;
      v.isNpcTraffic = true;
      const x = cfg.axis === 'z' ? cfg.lane : cfg.pos;
      const z = cfg.axis === 'z' ? cfg.pos : cfg.lane;
      v.group.position.set(x, this.world.getGroundHeight(x, z), z);
      v.group.rotation.y = cfg.axis === 'z' ? (cfg.dir === 1 ? 0 : Math.PI) : cfg.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      this.scene.add(v.group);
      this.npcCars.push({
        vehicle: v,
        laneXOrZ: cfg.lane,
        axis: cfg.axis,
        dir: cfg.dir,
        speed: cfg.speed,
        minPos: cfg.minPos,
        maxPos: cfg.maxPos,
        resumeCooldown: 0,
      });
    });

    // Core City NPC Riding Motorbikes & Scooters (Bonceng-capable!)
    const coreBikeConfigs: {
      type: 'motorbike' | 'scooter';
      lane: number;
      axis: 'x' | 'z';
      pos: number;
      dir: 1 | -1;
      color: number;
      shirt: number;
      helmet: number;
      minPos: number;
      maxPos: number;
      speed: number;
    }[] = [
      { type: 'motorbike', lane: 3.4, axis: 'z', pos: -22, dir: 1, color: 0xef4444, shirt: 0x10b981, helmet: 0xf8fafc, minPos: -106, maxPos: 106, speed: 9.2 },
      { type: 'scooter', lane: -3.4, axis: 'x', pos: 26, dir: -1, color: 0x38bdf8, shirt: 0xf59e0b, helmet: 0x0f172a, minPos: -106, maxPos: 106, speed: 8.4 },
      { type: 'motorbike', lane: 37.2, axis: 'z', pos: 45, dir: -1, color: 0xa855f7, shirt: 0xec4899, helmet: 0xfacc15, minPos: -106, maxPos: 106, speed: 9.8 },
      { type: 'scooter', lane: -40.2, axis: 'x', pos: -45, dir: 1, color: 0x14b8a6, shirt: 0x6366f1, helmet: 0xe2e8f0, minPos: -106, maxPos: 106, speed: 8.6 },
    ];

    coreBikeConfigs.forEach((cfg, idx) => {
      const v = createVehicleMesh(cfg.type, cfg.color, `npc_bike_${idx}`, {
        hasNpcRider: true,
        npcShirtColor: cfg.shirt,
        npcHelmetColor: cfg.helmet,
      });
      v.isNpcTraffic = true;
      v.driverDummy.visible = true;
      v.passengerDummy.visible = false;
      const x = cfg.axis === 'z' ? cfg.lane : cfg.pos;
      const z = cfg.axis === 'z' ? cfg.pos : cfg.lane;
      v.group.position.set(x, this.world.getGroundHeight(x, z), z);
      v.group.rotation.y = cfg.axis === 'z' ? (cfg.dir === 1 ? 0 : Math.PI) : cfg.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      this.scene.add(v.group);
      this.vehicles.push(v);
      this.npcCars.push({
        vehicle: v,
        laneXOrZ: cfg.lane,
        axis: cfg.axis,
        dir: cfg.dir,
        speed: cfg.speed,
        minPos: cfg.minPos,
        maxPos: cfg.maxPos,
        resumeCooldown: 0,
      });
    });

    // Dynamic Infinite-World Traffic Pool (follows curvy roads anywhere in the infinite map!)
    const outerTypes: VehicleType[] = ['sedan', 'motorbike', 'suv', 'boxtruck', 'scooter', 'pickup', 'sport', 'motorbike', 'sedan', 'scooter', 'boxtruck', 'suv', 'motorbike', 'pickup'];
    const outerColors = [0xef4444, 0x3b82f6, 0x10b981, 0xf97316, 0x8b5cf6, 0xeab308, 0x06b6d4, 0xec4899];

    outerTypes.forEach((vType, idx) => {
      const isBike = vType === 'motorbike' || vType === 'scooter';
      const v = createVehicleMesh(vType, outerColors[idx % outerColors.length], `dyn_npc_${idx}`, {
        hasNpcRider: isBike,
        npcShirtColor: shirtPalette[idx % shirtPalette.length],
        npcHelmetColor: idx % 2 === 0 ? 0xf8fafc : 0xfacc15,
      });
      v.isNpcTraffic = true;
      v.driverDummy.visible = isBike;
      v.passengerDummy.visible = false;

      const angle = (idx / outerTypes.length) * Math.PI * 2;
      const sx = -200 + Math.cos(angle) * 60;
      const sz = -200 + Math.sin(angle) * 60;
      v.group.position.set(sx, this.world.getGroundHeight(sx, sz), sz);
      v.group.rotation.y = angle;
      this.scene.add(v.group);
      if (isBike) this.vehicles.push(v);

      this.npcCars.push({
        vehicle: v,
        laneXOrZ: sx,
        axis: 'z',
        dir: 1,
        speed: isBike ? 11.8 : 13.5,
        minPos: -999999,
        maxPos: 999999,
        resumeCooldown: 0,
        isDynamicOuter: true,
        roadYaw: angle,
        retargetTimer: idx * 0.15,
      });
    });
  }

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  private onResize = () => {
    if (!this.renderer || !this.camera) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    this.keys[e.code] = true;

    if (e.code === 'KeyE') {
      this.triggerPrimaryInteract();
    } else if (e.code === 'KeyF') {
      this.triggerFishingAction();
    } else if (e.code === 'KeyC') {
      this.cycleCameraMode();
    } else if (e.code === 'KeyM') {
      this.toggleModal('map');
    } else if (e.code === 'KeyH') {
      this.toggleDockCollapse();
    } else if (e.code === 'Escape') {
      this.togglePause();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  public rotateCameraByDelta(dx: number, dy: number) {
    this.camYaw -= dx * 0.0055;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045, 0.12, 1.25);
  }

  public startGame() {
    this.hudState.started = true;
    this.hudState.paused = false;
    this.emitHUD();
  }

  public togglePause() {
    if (!this.hudState.started) return;
    this.hudState.paused = !this.hudState.paused;
    if (this.hudState.paused) {
      soundSystem.stopEngine();
    }
    this.emitHUD();
  }

  public toggleModal(modal: GameHUDState['activeModal']) {
    this.hudState.activeModal = this.hudState.activeModal === modal ? 'none' : modal;
    this.emitHUD();
  }

  public toggleDockCollapse() {
    this.hudState.dockCollapsed = !this.hudState.dockCollapsed;
    this.emitHUD();
  }

  public cycleCameraMode() {
    const modes: CameraMode[] = ['third_person', 'far_chase', 'hood'];
    const nextIdx = (modes.indexOf(this.cameraMode) + 1) % modes.length;
    this.cameraMode = modes[nextIdx];
    this.hudState.cameraMode = this.cameraMode;
    this.emitHUD();
  }

  public toggleMissions() {
    const next = !this.saveData.missionsActive;
    this.saveData.missionsActive = next;
    this.hudState.missionsActive = next;
    this.hudState.activeMission = next ? this.getFirstIncompleteMission() : null;
    saveGameData(this.saveData);
    this.showNotification(next ? 'Mode Misi Diaktifkan!' : 'Mode Misi Dinonaktifkan (Jelajah Bebas).');
    this.emitHUD();
  }

  public toggleCourierJob() {
    const next = !this.saveData.courierJobActive;
    this.saveData.courierJobActive = next;
    this.hudState.courierJobActive = next;
    saveGameData(this.saveData);

    if (next) {
      this.assignNextCourierJob(true);
    } else {
      this.activeCourierJob = null;
      this.hudState.activeCourierJob = null;
      this.showNotification('Mode Kurir / Driver Dinonaktifkan.');
      this.emitHUD();
    }
  }

  private assignNextCourierJob(announce: boolean) {
    this.courierSeed += 1;
    const actorPos = this.activeVehicle ? this.activeVehicle.group.position : this.playerPos;

    // Pick a pickup near current region or from city/station nodes
    const roadPt = sampleNearbyRoadPoint(actorPos.x, actorPos.z, 70, 220);
    const pickupNode = COURIER_NODES[(this.courierSeed * 3) % COURIER_NODES.length];
    let dropoffNode = COURIER_NODES[(this.courierSeed * 5 + 2) % COURIER_NODES.length];
    if (dropoffNode.label === pickupNode.label) {
      dropoffNode = COURIER_NODES[(this.courierSeed + 1) % COURIER_NODES.length];
    }

    const useLocalRoad = Math.hypot(actorPos.x, actorPos.z) > 450 && roadPt !== null;
    const pickupPos = useLocalRoad && roadPt ? { x: Math.round(roadPt.x), z: Math.round(roadPt.z) } : { x: pickupNode.x, z: pickupNode.z };
    const pickupLabel = useLocalRoad ? 'Titik Jemput Kota Baru' : pickupNode.label;

    const dist = Math.hypot(dropoffNode.x - pickupPos.x, dropoffNode.z - pickupPos.z);
    const reward = Math.min(420, Math.max(150, Math.round(120 + dist * 0.4)));

    this.activeCourierJob = {
      id: `job_${Date.now()}`,
      title: `Job Kurir / Driver #${this.courierSeed}`,
      pickupLabel,
      dropoffLabel: dropoffNode.label,
      pickupPos,
      dropoffPos: { x: dropoffNode.x, z: dropoffNode.z },
      pickedUp: false,
      reward,
    };
    this.hudState.activeCourierJob = { ...this.activeCourierJob };
    if (announce) {
      this.showNotification(`Order Kurir Baru: Jemput di ${pickupLabel} → Antar ke ${dropoffNode.label} (+$${reward})`);
    }
    this.emitHUD();
  }

  public toggleTrainSpeedBoost() {
    if (!this.inTrain) return;
    this.trainSpeedBoost = !this.trainSpeedBoost;
    this.hudState.trainSpeedBoost = this.trainSpeedBoost;
    this.showNotification(this.trainSpeedBoost ? 'Kereta Mode Ekspres (Cepat)!' : 'Kereta Mode Wisata Santai.');
    this.emitHUD();
  }

  public updateSettings(partial: Partial<SaveData['settings']>) {
    this.saveData.settings = { ...this.saveData.settings, ...partial };
    soundSystem.setEnabled(this.saveData.settings.soundEnabled);
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.enabled = this.saveData.settings.graphicsQuality !== 'low';
    }
    saveGameData(this.saveData);
    this.emitHUD();
  }

  public resetAllProgress() {
    this.saveData = resetGameData();
    this.missions = hydrateMissions(this.saveData);
    this.activeCourierJob = null;
    this.hudState.money = this.saveData.money;
    this.hudState.inventory = this.saveData.inventory;
    this.hudState.ownedVehicles = this.saveData.ownedVehicles;
    this.hudState.missions = this.missions;
    this.hudState.missionsActive = this.saveData.missionsActive;
    this.hudState.courierJobActive = this.saveData.courierJobActive;
    this.hudState.activeCourierJob = null;
    this.hudState.activeMission = this.saveData.missionsActive ? this.getFirstIncompleteMission() : null;
    this.hudState.hasDeliveryPackage = false;
    this.showNotification('Data permainan berhasil direset ke awal.');
    this.emitHUD();
  }

  public buyOrSpawnVehicle(type: VehicleType) {
    const spec = VEHICLE_SPECS[type];
    const owned = this.saveData.ownedVehicles.includes(type);
    if (!owned) {
      if (this.saveData.money < spec.price) {
        this.showNotification(`Uang tidak cukup! Butuh $${spec.price}`);
        return;
      }
      this.saveData.money -= spec.price;
      this.saveData = unlockVehicleInSave(this.saveData, type);
      soundSystem.playCashRegister();
    }

    let v = this.vehicles.find((veh) => veh.type === type && !veh.isNpcTraffic);
    if (!v) {
      v = createVehicleMesh(type, spec.color, 'custom', { hasNpcRider: false });
      this.scene.add(v.group);
      this.vehicles.push(v);
    }

    const px = this.activeVehicle ? this.activeVehicle.group.position.x : this.playerPos.x;
    const pz = this.activeVehicle ? this.activeVehicle.group.position.z : this.playerPos.z;
    const spawnX = px + 4.5;
    const spawnZ = pz + 2.5;
    v.group.position.set(spawnX, this.world.getGroundHeight(spawnX, spawnZ), spawnZ);
    v.fuel = 100;
    v.health = 100;

    this.hudState.money = this.saveData.money;
    this.hudState.ownedVehicles = [...this.saveData.ownedVehicles];
    this.hudState.activeModal = 'none';
    this.showNotification(`${spec.name} siap dikendarai di dekatmu!`);
    this.emitHUD();
  }

  public triggerPrimaryInteract() {
    if (!this.hudState.started || this.hudState.paused) return;

    // 0. If currently riding the train, disembark cleanly!
    if (this.inTrain) {
      this.exitTrain();
      return;
    }

    // 1. Fishing reel in / cancel
    if (this.hudState.fishingState === 'biting') {
      this.catchFishNow();
      return;
    }
    if (this.hudState.fishingState !== 'idle') {
      this.cancelFishing();
      return;
    }

    const actorPos = this.activeVehicle ? this.activeVehicle.group.position : this.playerPos;

    // 2. Active Courier / Driver Job Pickup or Dropoff (works on foot OR from vehicle!)
    if (this.saveData.courierJobActive && this.activeCourierJob) {
      const target = this.activeCourierJob.pickedUp ? this.activeCourierJob.dropoffPos : this.activeCourierJob.pickupPos;
      if (Math.hypot(actorPos.x - target.x, actorPos.z - target.z) <= 13) {
        if (!this.activeCourierJob.pickedUp) {
          this.activeCourierJob.pickedUp = true;
          this.hudState.activeCourierJob = { ...this.activeCourierJob };
          soundSystem.playCashRegister();
          this.showNotification(`Muatan diambil! Antar ke ${this.activeCourierJob.dropoffLabel}.`);
        } else {
          const reward = this.activeCourierJob.reward;
          this.saveData.money += reward;
          this.hudState.money = this.saveData.money;
          saveGameData(this.saveData);
          soundSystem.playMissionComplete();
          this.showNotification(`Pengantaran Selesai! Bayaran Kurir +$${reward}`);
          this.assignNextCourierJob(true);
        }
        this.emitHUD();
        return;
      }
    }

    // 3. Check nearby train directly (if walking near tracks)
    if (!this.activeVehicle) {
      const rw = this.world.railway;
      const distToTrain = Math.hypot(this.playerPos.x - rw.trainX, this.playerPos.z - rw.trainZ);
      if (distToTrain < 16) {
        this.boardTrain();
        return;
      }
    }

    // 4. Interactive zones (Stations, Gas station, Workshop, Fish Market, Delivery, Secret)
    const zone = this.findNearestZone(actorPos.x, actorPos.z);
    if (zone && zone.type !== 'fishing') {
      this.handleZoneInteraction(zone);
      return;
    }

    // 5. Enter or Exit Vehicle
    if (this.activeVehicle) {
      this.exitVehicle();
      return;
    }

    const nearestCar = this.findNearestVehicle(this.playerPos.x, this.playerPos.z, 4.8);
    if (nearestCar) {
      this.enterVehicle(nearestCar);
      return;
    }

    // 6. Fishing dock / shoreline
    if (zone && zone.type === 'fishing') {
      this.triggerFishingAction();
    }
  }

  private boardTrain(stationLoopDist?: number, stationName?: string) {
    this.cancelFishing();
    if (this.activeVehicle) {
      this.exitVehicle();
    }
    const rw = this.world.railway;
    if (stationLoopDist !== undefined) {
      // Express arrival right to the player's station so there's zero wait
      const distOnLoop = Math.min(
        Math.abs(rw.trainDist - stationLoopDist),
        RAIL_LOOP_LENGTH - Math.abs(rw.trainDist - stationLoopDist)
      );
      if (distOnLoop > 35) {
        rw.trainDist = stationLoopDist;
        rw.dwellTimer = 1.2;
      }
    }
    this.inTrain = true;
    this.trainSpeedBoost = false;
    this.playerRig.root.visible = false;
    rw.train.passengerDummy.visible = true;
    this.hudState.inTrain = true;
    this.hudState.trainSpeedBoost = false;
    this.hudState.trainStationName = stationName || 'Kereta Wisata Kota';
    soundSystem.playTrainHorn();
    this.showNotification('Naik Kereta Wisata! Tekan E untuk turun atau W/Tombol untuk percepat.');
    this.emitHUD();
  }

  private exitTrain() {
    if (!this.inTrain) return;
    const rw = this.world.railway;
    this.inTrain = false;
    this.trainSpeedBoost = false;
    rw.train.passengerDummy.visible = false;

    // If stopped at a station, step directly onto the station platform
    const nearStation = TRAIN_STATIONS.find(
      (st) => Math.hypot(rw.trainX - st.x, rw.trainZ - st.z) < 28
    );

    if (nearStation) {
      this.playerPos.set(nearStation.x, 0.55, nearStation.z);
    } else {
      const sample = sampleRailAtDist(rw.trainDist - 12.2);
      const sideX = sample.x + Math.sin(sample.yaw) * 4.5;
      const sideZ = sample.z + Math.cos(sample.yaw) * 4.5;
      this.playerPos.set(sideX, this.world.getGroundHeight(sideX, sideZ), sideZ);
    }

    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.visible = true;
    this.hudState.inTrain = false;
    this.hudState.trainSpeedBoost = false;
    this.showNotification(nearStation ? `Turun di ${nearStation.name}` : 'Turun dari Kereta Wisata.');
    this.emitHUD();
  }

  private handleZoneInteraction(zone: InteractZone) {
    if (zone.type === 'train_station') {
      const st = TRAIN_STATIONS.find((s) => `zone_${s.id}` === zone.id);
      this.boardTrain(st?.loopDist, st?.name);
      return;
    }

    if (zone.type === 'fish_market') {
      if (this.saveData.inventory.length === 0) {
        this.showNotification('Inventaris ikan masih kosong! Memancinglah di Dermaga Danau dulu.');
        return;
      }
      const totalEarned = this.saveData.inventory.reduce((acc, f) => acc + f.price, 0);
      const count = this.saveData.inventory.length;
      this.saveData.money += totalEarned;
      this.saveData.inventory = [];
      this.hudState.money = this.saveData.money;
      this.hudState.inventory = [];
      soundSystem.playCashRegister();
      this.showNotification(`Terjual ${count} ekor ikan seharga +$${totalEarned}!`);
      this.advanceMission('m_sell_fish', 1);
      saveGameData(this.saveData);
      this.emitHUD();
    } else if (zone.type === 'gas_station') {
      const targetCar = this.activeVehicle || this.findNearestVehicle(zone.x, zone.z, 12);
      if (!targetCar) {
        this.showNotification('Bawa mobilmu ke Pom Bensin untuk mengisi bahan bakar!');
        return;
      }
      const cost = 25;
      if (this.saveData.money < cost) {
        this.showNotification('Uang tidak cukup untuk isi bensin ($25)!');
        return;
      }
      this.saveData.money -= cost;
      targetCar.fuel = 100;
      this.hudState.money = this.saveData.money;
      this.hudState.fuel = 100;
      soundSystem.playCashRegister();
      this.showNotification('Tangki bahan bakar penuh (100%)!');
      this.advanceMission('m_gas', 1);
      saveGameData(this.saveData);
      this.emitHUD();
    } else if (zone.type === 'workshop') {
      if (this.saveData.hasDeliveryPackage) {
        this.saveData.hasDeliveryPackage = false;
        this.hudState.hasDeliveryPackage = false;
        this.saveData.money += 120;
        this.hudState.money = this.saveData.money;
        soundSystem.playCashRegister();
        this.showNotification('Paket suku cadang diterima Bengkel! Bonus +$120');
        this.advanceMission('m_delivery', 2);
        saveGameData(this.saveData);
        this.emitHUD();
        return;
      }
      const targetCar = this.activeVehicle || this.findNearestVehicle(zone.x, zone.z, 12);
      if (targetCar) {
        targetCar.health = 100;
        this.hudState.vehicleHealth = 100;
        soundSystem.playCashRegister();
        this.showNotification(`${targetCar.name} selesai diperbaiki hingga kondisi 100%!`);
        this.emitHUD();
      } else {
        this.showNotification('Bengkel Kota: Bawa kendaraanmu atau antar paket dari Minimarket.');
      }
    } else if (zone.type === 'delivery_pickup') {
      if (this.saveData.hasDeliveryPackage) {
        this.showNotification('Kamu sudah membawa Paket! Antarkan ke Bengkel Kota di Selatan.');
        return;
      }
      this.saveData.hasDeliveryPackage = true;
      this.hudState.hasDeliveryPackage = true;
      soundSystem.playCashRegister();
      this.showNotification('Paket diambil dari Minimarket! Antarkan ke Bengkel Kota (X: -22, Z: 48).');
      const m = this.missions.find((ms) => ms.id === 'm_delivery');
      if (m && !m.completed && m.progress < 1) {
        m.progress = 1;
        m.targetPos = { x: -22, z: 48 };
      }
      saveGameData(this.saveData);
      this.emitHUD();
    } else if (zone.type === 'car_shop') {
      this.toggleModal('shop');
    } else if (zone.type === 'secret_spot') {
      this.advanceMission('m_secret', 1);
      this.showNotification('Selamat! Kamu menemukan Monumen Emas Rahasia!');
    }
  }

  public enterVehicle(vehicle: VehicleInstance) {
    this.cancelFishing();
    this.activeVehicle = vehicle;
    this.playerRig.root.visible = false;

    if (!vehicle.hasOpenCabin) {
      vehicle.driverDummy.visible = false;
      vehicle.passengerDummy.visible = false;
      this.hudState.isPillion = false;
    } else if (vehicle.hasNpcRider) {
      vehicle.driverDummy.visible = true;
      vehicle.passengerDummy.visible = true;
      this.hudState.isPillion = true;
      this.showNotification(`Bonceng ${vehicle.name}! Kamu yang mengendalikan motor.`);
    } else {
      vehicle.driverDummy.visible = true;
      vehicle.passengerDummy.visible = false;
      this.hudState.isPillion = false;
    }

    this.hudState.inVehicle = true;
    this.hudState.activeVehicleName = vehicle.name;
    this.hudState.fuel = Math.round(vehicle.fuel);
    this.hudState.vehicleHealth = Math.round(vehicle.health);
    this.camYaw = vehicle.group.rotation.y;
    soundSystem.startEngine();
    this.advanceMission('m_drive', 1);
    this.emitHUD();
  }

  public exitVehicle() {
    if (!this.activeVehicle) return;
    const v = this.activeVehicle;
    v.speed = 0;

    if (v.hasOpenCabin && v.hasNpcRider) {
      v.passengerDummy.visible = false;
      v.driverDummy.visible = true;
      const npcEntry = this.npcCars.find((c) => c.vehicle === v);
      if (npcEntry) {
        npcEntry.resumeCooldown = 2.2;
      }
    } else {
      v.driverDummy.visible = false;
      v.passengerDummy.visible = false;
    }

    soundSystem.stopEngine();

    const angle = v.group.rotation.y;
    const safeOffsetX = Math.cos(angle) * (v.halfWidth + 1.15);
    const safeOffsetZ = -Math.sin(angle) * (v.halfWidth + 1.15);
    const targetX = v.group.position.x + safeOffsetX;
    const targetZ = v.group.position.z + safeOffsetZ;
    const groundY = this.world.getGroundHeight(targetX, targetZ);

    this.playerPos.set(targetX, groundY, targetZ);
    this.playerYaw = angle;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.root.visible = true;

    this.activeVehicle = null;
    this.hudState.inVehicle = false;
    this.hudState.isPillion = false;
    this.hudState.speedKmh = 0;
    this.emitHUD();
  }

  public triggerFishingAction() {
    if (!this.hudState.started || this.hudState.paused) return;
    if (this.activeVehicle || this.inTrain) {
      this.showNotification('Keluar dari kendaraan terlebih dahulu untuk memancing!');
      return;
    }

    if (this.hudState.fishingState === 'biting') {
      this.catchFishNow();
      return;
    }

    if (this.hudState.fishingState !== 'idle') {
      this.cancelFishing();
      return;
    }

    const distToLake = Math.hypot(this.playerPos.x - 92, this.playerPos.z - 20);
    const onDock = this.playerPos.x >= 64 && this.playerPos.x <= 88 && Math.abs(this.playerPos.z - 22) <= 10;
    const onBeach = this.playerPos.z >= 115 && this.playerPos.z <= 145 && Math.abs(this.playerPos.x) <= 85;
    const procLake = isNearProceduralLake(this.playerPos.x, this.playerPos.z);

    if (!onDock && distToLake > 48 && !onBeach && !procLake) {
      this.showNotification('Berjalanlah ke tepi danau atau pantai selatan untuk memancing!');
      return;
    }

    if (onBeach) {
      this.playerYaw = 0;
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.fishingRod.visible = true;
      this.playerRig.rightArmPivot.rotation.x = -0.85;
      this.playerRig.bobber.position.set(this.playerPos.x, 0.08, Math.min(143, this.playerPos.z + 6.0));
      this.playerRig.bobber.visible = true;
    } else if (procLake) {
      this.playerYaw = Math.atan2(procLake.x - this.playerPos.x, procLake.z - this.playerPos.z);
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.fishingRod.visible = true;
      this.playerRig.rightArmPivot.rotation.x = -0.85;
      const bobX = this.playerPos.x + Math.sin(this.playerYaw) * 6.0;
      const bobZ = this.playerPos.z + Math.cos(this.playerYaw) * 6.0;
      this.playerRig.bobber.position.set(bobX, 0.14, bobZ);
      this.playerRig.bobber.visible = true;
    } else {
      this.playerYaw = Math.atan2(95 - this.playerPos.x, 22 - this.playerPos.z);
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.fishingRod.visible = true;
      this.playerRig.rightArmPivot.rotation.x = -0.85;
      const bobX = this.playerPos.x + Math.sin(this.playerYaw) * 6.5;
      const bobZ = this.playerPos.z + Math.cos(this.playerYaw) * 6.5;
      this.playerRig.bobber.position.set(bobX, 0.22, bobZ);
      this.playerRig.bobber.visible = true;
    }

    soundSystem.playSplash();
    this.hudState.fishingState = 'waiting';
    this.hudState.lastCaughtFish = null;
    this.fishingTimer = 2.5 + Math.random() * 2.3;
    this.emitHUD();
  }

  private catchFishNow() {
    const roll = Math.random();
    let template = FISH_CATALOG[0];
    if (roll > 0.92) template = FISH_CATALOG[4];
    else if (roll > 0.76) template = FISH_CATALOG[3];
    else if (roll > 0.52) template = FISH_CATALOG[2];
    else if (roll > 0.25) template = FISH_CATALOG[1];

    const weight = Number((0.4 + Math.random() * 3.8).toFixed(2));
    const caught: FishItem = {
      id: `fish_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      name: template.name,
      rarity: template.rarity,
      price: template.price,
      color: template.color,
      weight,
    };

    this.saveData.inventory.push(caught);
    this.saveData.totalFishCaught += 1;
    saveGameData(this.saveData);

    this.playerRig.fishingRod.visible = false;
    this.playerRig.bobber.visible = false;
    this.hudState.fishingState = 'caught';
    this.hudState.lastCaughtFish = caught;
    this.hudState.inventory = [...this.saveData.inventory];

    soundSystem.playMissionComplete();
    this.showNotification(`Berhasil menangkap ${caught.name} (${weight} kg) senilai $${caught.price}!`);
    this.advanceMission('m_fish3', 1);

    setTimeout(() => {
      if (this.hudState.fishingState === 'caught') {
        this.hudState.fishingState = 'idle';
        this.emitHUD();
      }
    }, 2200);

    this.emitHUD();
  }

  private cancelFishing() {
    this.playerRig.fishingRod.visible = false;
    this.playerRig.bobber.visible = false;
    this.hudState.fishingState = 'idle';
    this.emitHUD();
  }

  private advanceMission(missionId: string, amount: number) {
    if (!this.saveData.missionsActive) return;
    const m = this.missions.find((item) => item.id === missionId);
    if (!m || m.completed) return;

    m.progress = Math.min(m.goal, m.progress + amount);
    if (m.progress >= m.goal) {
      m.completed = true;
      if (!this.saveData.completedMissions.includes(m.id)) {
        this.saveData.completedMissions.push(m.id);
      }
      this.saveData.money += m.reward;
      this.hudState.money = this.saveData.money;
      this.hudState.activeMission = this.getFirstIncompleteMission();
      saveGameData(this.saveData);
      soundSystem.playMissionComplete();
      this.showNotification(`Misi Selesai: ${m.title}! Hadiah +$${m.reward}`);
    }
    this.emitHUD();
  }

  public showNotification(msg: string) {
    this.hudState.notification = msg;
    this.notificationTimer = 4.0;
    this.emitHUD();
  }

  private findNearestVehicle(x: number, z: number, maxDist: number): VehicleInstance | null {
    let best: VehicleInstance | null = null;
    let bestDist = maxDist;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.group.position.x - x, v.group.position.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }
    return best;
  }

  private findNearestZone(x: number, z: number): InteractZone | null {
    for (const zItem of this.world.interactZones) {
      const d = Math.hypot(zItem.x - x, zItem.z - z);
      if (d <= zItem.radius) return zItem;
    }
    return null;
  }

  private checkCollision(x: number, z: number, radius: number): boolean {
    // Infinite open-world: only solid buildings, walls, trees, rocks, and closed crossing barriers collide!
    const activeColliders = this.world.getAllActiveColliders();
    for (const box of activeColliders) {
      if (
        x + radius > box.minX &&
        x - radius < box.maxX &&
        z + radius > box.minZ &&
        z - radius < box.maxZ
      ) {
        return true;
      }
    }

    if (this.world.railway.isGateClosed && Math.abs(x) < 50) {
      if (Math.abs(z - this.world.railway.railZ) < 3.6) {
        return true;
      }
    }

    return false;
  }

  private syncInputFromKeyboard() {
    let kbForward = 0;
    let kbRight = 0;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) kbForward += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) kbForward -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) kbRight += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) kbRight -= 1;

    this.effectiveForward = kbForward !== 0 ? kbForward : this.input.forward;
    this.effectiveRight = kbRight !== 0 ? kbRight : this.input.right;
    this.effectiveJump = Boolean(this.keys['Space']) || this.input.jump;
    this.effectiveSprint = Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']) || this.input.sprint;
    this.effectiveBrake = Boolean(this.keys['Space']) || this.input.brake;
  }

  private effectiveForward = 0;
  private effectiveRight = 0;
  private effectiveJump = false;
  private effectiveSprint = false;
  private effectiveBrake = false;

  private updatePlayer(dt: number) {
    if (this.hudState.fishingState === 'waiting' || this.hudState.fishingState === 'biting') {
      if (Math.abs(this.effectiveForward) > 0.2 || Math.abs(this.effectiveRight) > 0.2) {
        this.cancelFishing();
      } else {
        return;
      }
    }

    const moveSpeed = this.effectiveSprint ? 10.5 : 6.2;
    const hasMoveInput = Math.abs(this.effectiveForward) > 0.05 || Math.abs(this.effectiveRight) > 0.05;

    if (hasMoveInput) {
      _forward.set(Math.sin(this.camYaw), 0, Math.cos(this.camYaw)).normalize();
      _right.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw)).normalize();

      _moveDir
        .set(0, 0, 0)
        .addScaledVector(_forward, this.effectiveForward)
        .addScaledVector(_right, -this.effectiveRight);

      if (_moveDir.lengthSq() > 1) _moveDir.normalize();

      const stepX = _moveDir.x * moveSpeed * dt;
      const stepZ = _moveDir.z * moveSpeed * dt;

      if (!this.checkCollision(this.playerPos.x + stepX, this.playerPos.z, 0.55)) {
        this.playerPos.x += stepX;
      }
      if (!this.checkCollision(this.playerPos.x, this.playerPos.z + stepZ, 0.55)) {
        this.playerPos.z += stepZ;
      }

      const movedDist = Math.hypot(stepX, stepZ);
      this.distanceWalked += movedDist;
      if (this.distanceWalked >= 1) {
        this.advanceMission('m_explore', this.distanceWalked);
        this.distanceWalked = 0;
      }

      const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 12);

      this.walkAnimTime += dt * (this.effectiveSprint ? 14 : 9);
      const swing = Math.sin(this.walkAnimTime) * (this.effectiveSprint ? 0.78 : 0.52);
      this.playerRig.leftLegPivot.rotation.x = swing;
      this.playerRig.rightLegPivot.rotation.x = -swing;
      this.playerRig.leftArmPivot.rotation.x = -swing * 0.85;
      this.playerRig.rightArmPivot.rotation.x = swing * 0.85;

      if (this.isGrounded) {
        soundSystem.playFootstep(this.effectiveSprint);
      }
    } else {
      this.playerRig.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.leftLegPivot.rotation.x, 0, 10, dt);
      this.playerRig.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.rightLegPivot.rotation.x, 0, 10, dt);
      this.playerRig.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.leftArmPivot.rotation.x, 0, 10, dt);
      this.playerRig.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.rightArmPivot.rotation.x, 0, 10, dt);
    }

    const groundY = this.world.getGroundHeight(this.playerPos.x, this.playerPos.z);
    if (this.effectiveJump && this.isGrounded) {
      this.playerVelY = 8.2;
      this.isGrounded = false;
      soundSystem.playJump();
    }

    this.playerVelY -= 21.0 * dt;
    this.playerPos.y += this.playerVelY * dt;

    if (this.playerPos.y <= groundY) {
      this.playerPos.y = groundY;
      this.playerVelY = 0;
      this.isGrounded = true;
    }

    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
  }

  private updateActiveVehicle(dt: number) {
    const v = this.activeVehicle;
    if (!v) return;

    const throttle = this.effectiveForward;
    const steerInput = -this.effectiveRight;

    if (Math.abs(throttle) > 0.1 && v.fuel > 0) {
      v.fuel = Math.max(0, v.fuel - dt * 0.45);
    }

    const canAccelerate = v.fuel > 0;
    if (this.effectiveBrake) {
      v.speed = THREE.MathUtils.damp(v.speed, 0, 5.5, dt);
    } else if (Math.abs(throttle) > 0.05 && canAccelerate) {
      const targetMax = throttle > 0 ? v.maxSpeed : -v.maxSpeed * 0.45;
      v.speed = THREE.MathUtils.damp(v.speed, targetMax * Math.abs(throttle), v.acceleration * 0.08, dt);
    } else {
      v.speed = THREE.MathUtils.damp(v.speed, 0, 1.8, dt);
    }

    v.steering = THREE.MathUtils.damp(v.steering, steerInput * 0.55, 8, dt);
    v.frontWheelPivots.forEach((p) => {
      p.rotation.y = v.steering;
    });

    const brakingNow = this.effectiveBrake || (throttle < -0.1 && v.speed > 1);
    v.brakeLights.forEach((bm) => {
      bm.emissiveIntensity = brakingNow ? 2.2 : 0.25;
    });

    if (Math.abs(v.speed) > 0.2) {
      const dirSign = v.speed >= 0 ? 1 : -1;
      v.group.rotation.y += v.steering * v.handling * dirSign * dt * Math.min(1, Math.abs(v.speed) / 6);
    }

    const heading = v.group.rotation.y;
    const vx = Math.sin(heading) * v.speed * dt;
    const vz = Math.cos(heading) * v.speed * dt;
    const nextX = v.group.position.x + vx;
    const nextZ = v.group.position.z + vz;

    const isWaterVehicle = v.type === 'jetski';
    let blocked = false;

    if (isWaterVehicle) {
      if (nextZ < 124) {
        blocked = true;
        this.showNotification('JetSki hanya dapat melaju di perairan laut pantai!');
      } else if (nextZ > 146.2 || Math.abs(nextX) > 91) {
        blocked = true;
        this.showNotification('Batas Perairan: Pelampung membatasi area laut pantai!');
      } else {
        blocked = this.checkCollision(nextX, nextZ, v.halfWidth);
      }
    } else {
      // Keep land vehicles out of the starting beach cove bay water, while outer worlds extend infinitely south!
      if (Math.abs(nextX) < 96 && nextZ > 124 && nextZ < 164) {
        blocked = true;
      } else {
        blocked = this.checkCollision(nextX, nextZ, v.halfWidth);
      }
    }

    if (!blocked) {
      v.group.position.x = nextX;
      v.group.position.z = nextZ;
    } else {
      if (Math.abs(v.speed) > 6) {
        v.health = Math.max(15, v.health - Math.abs(v.speed) * 0.6);
      }
      v.speed = -v.speed * 0.32;
    }

    let groundY = this.world.getGroundHeight(v.group.position.x, v.group.position.z);
    if (isWaterVehicle) {
      const waterBob = Math.sin(Date.now() * 0.005) * 0.05 + Math.min(0.08, Math.abs(v.speed) * 0.003);
      groundY = 0.04 + waterBob;
    }
    v.group.position.y = THREE.MathUtils.damp(v.group.position.y, groundY, 14, dt);

    let slopePitch = 0;
    if (!isWaterVehicle) {
      const sampleDist = 1.4;
      const aheadY = this.world.getGroundHeight(
        v.group.position.x + Math.sin(heading) * sampleDist,
        v.group.position.z + Math.cos(heading) * sampleDist
      );
      const behindY = this.world.getGroundHeight(
        v.group.position.x - Math.sin(heading) * sampleDist,
        v.group.position.z - Math.cos(heading) * sampleDist
      );
      slopePitch = THREE.MathUtils.clamp(-Math.atan2(aheadY - behindY, sampleDist * 2), -0.45, 0.45);
    }

    const leanMult = v.type === 'motorbike' || v.type === 'scooter' ? 0.24 : 0.065;
    const targetPitch = slopePitch - throttle * 0.035;
    const targetRoll = -steerInput * (v.speed / v.maxSpeed) * leanMult;
    v.bodyGroup.rotation.x = THREE.MathUtils.damp(v.bodyGroup.rotation.x, targetPitch, 8, dt);
    v.bodyGroup.rotation.z = THREE.MathUtils.damp(v.bodyGroup.rotation.z, targetRoll, 8, dt);

    const wheelSpin = v.speed * dt * 2.2;
    v.wheels.forEach((w) => {
      w.rotation.x += wheelSpin;
    });

    this.playerPos.copy(v.group.position);
    this.playerYaw = v.group.rotation.y;

    if (Math.abs(v.speed) > 2.0) {
      let angleDiff = v.group.rotation.y - this.camYaw;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      this.camYaw += angleDiff * dt * 2.4;
    }

    soundSystem.updateEngine(v.speed / v.maxSpeed, brakingNow);
  }

  private updateCamera(dt: number) {
    if (this.inTrain) {
      const rw = this.world.railway;
      const w1 = rw.train.wagons[0];
      const trainTarget = w1.position;
      if (this.cameraMode === 'hood') {
        const yaw = w1.rotation.y;
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        // Inside Wagon 1 near the right panoramic window looking forward along the route
        const camLx = 0.5;
        const camLz = 0.88;
        const lookLx = 22;
        const lookLz = 3.8;
        this.camera.position.set(
          trainTarget.x + camLx * cosY + camLz * sinY,
          2.55,
          trainTarget.z - camLx * sinY + camLz * cosY
        );
        _camTarget.set(
          trainTarget.x + lookLx * cosY + lookLz * sinY,
          2.35,
          trainTarget.z - lookLx * sinY + lookLz * cosY
        );
        this.camera.lookAt(_camTarget);
        return;
      }
      const dist = this.cameraMode === 'far_chase' ? 21 : 14.5;
      _camTarget.set(trainTarget.x, 2.35, trainTarget.z);
      const horizDist = dist * Math.cos(this.camPitch);
      const vertDist = dist * Math.sin(this.camPitch);
      _camOffset.set(-Math.sin(this.camYaw) * horizDist, vertDist, -Math.cos(this.camYaw) * horizDist);
      this.camera.position.set(
        _camTarget.x + _camOffset.x,
        Math.max(1.9, _camTarget.y + _camOffset.y),
        _camTarget.z + _camOffset.z
      );
      this.camera.lookAt(_camTarget);
      return;
    }

    const targetObjPos = this.activeVehicle ? this.activeVehicle.group.position : this.playerPos;

    if (this.activeVehicle && this.cameraMode === 'hood') {
      const heading = this.activeVehicle.group.rotation.y;
      const isBox = this.activeVehicle.type === 'boxtruck';
      const hoodForward = isBox ? 2.18 : 0.8;
      const hoodHeight = isBox ? 1.98 : 1.65;
      _desiredCamPos.set(
        targetObjPos.x + Math.sin(heading) * hoodForward,
        targetObjPos.y + hoodHeight,
        targetObjPos.z + Math.cos(heading) * hoodForward
      );
      _camTarget.set(
        targetObjPos.x + Math.sin(heading) * 18,
        targetObjPos.y + (isBox ? 1.7 : 1.4),
        targetObjPos.z + Math.cos(heading) * 18
      );
      this.camera.position.lerp(_desiredCamPos, Math.min(1, dt * 16));
      this.camera.lookAt(_camTarget);
      return;
    }

    const allInteriors = this.world.getAllActiveInteriors();
    const activeInterior = allInteriors.find(
      (room) =>
        targetObjPos.x >= room.minX &&
        targetObjPos.x <= room.maxX &&
        targetObjPos.z >= room.minZ &&
        targetObjPos.z <= room.maxZ
    );

    const baseDist = this.activeVehicle
      ? this.cameraMode === 'far_chase'
        ? 13.5
        : this.activeVehicle.type === 'boxtruck'
        ? 10.4
        : 9.2
      : this.cameraMode === 'far_chase'
      ? 9.5
      : 6.4;
    const dist = activeInterior ? 3.5 : baseDist;
    const effectivePitch = activeInterior ? Math.min(this.camPitch, 0.34) : this.camPitch;

    const heightOffset = this.activeVehicle
      ? this.activeVehicle.type === 'boxtruck'
        ? 2.65
        : 2.1
      : activeInterior
      ? 1.55
      : 1.65;
    _camTarget.set(targetObjPos.x, targetObjPos.y + heightOffset, targetObjPos.z);

    const horizDist = dist * Math.cos(effectivePitch);
    const vertDist = dist * Math.sin(effectivePitch);

    _camOffset.set(
      -Math.sin(this.camYaw) * horizDist,
      vertDist,
      -Math.cos(this.camYaw) * horizDist
    );

    _desiredCamPos.copy(_camTarget).add(_camOffset);

    if (activeInterior) {
      _desiredCamPos.x = THREE.MathUtils.clamp(_desiredCamPos.x, activeInterior.minX + 0.55, activeInterior.maxX - 0.55);
      _desiredCamPos.z = THREE.MathUtils.clamp(_desiredCamPos.z, activeInterior.minZ + 0.55, activeInterior.maxZ - 0.55);
      _desiredCamPos.y = THREE.MathUtils.clamp(_desiredCamPos.y, targetObjPos.y + 1.0, activeInterior.ceilingY - 0.45);
    } else {
      const minGroundAtCam = this.world.getGroundHeight(_desiredCamPos.x, _desiredCamPos.z) + 0.85;
      if (_desiredCamPos.y < minGroundAtCam) {
        _desiredCamPos.y = minGroundAtCam;
      }
    }

    const dampLambda = this.activeVehicle ? 10 : 14;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _desiredCamPos.x, dampLambda, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _desiredCamPos.y, dampLambda, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _desiredCamPos.z, dampLambda, dt);
    this.camera.lookAt(_camTarget);
  }

  private updateTrafficLights(dt: number) {
    this.trafficTimer = (this.trafficTimer + dt) % 20;
    const t = this.trafficTimer;

    let phase: TrafficLightGroup['phase'] = 'NS_GREEN';
    if (t < 8) phase = 'NS_GREEN';
    else if (t < 10) phase = 'NS_YELLOW';
    else if (t < 18) phase = 'EW_GREEN';
    else phase = 'EW_YELLOW';

    for (const tl of this.world.trafficLights) {
      tl.phase = phase;
      tl.nsGreen.emissiveIntensity = phase === 'NS_GREEN' ? 1.8 : 0;
      tl.nsYellow.emissiveIntensity = phase === 'NS_YELLOW' ? 1.8 : 0;
      tl.nsRed.emissiveIntensity = phase === 'EW_GREEN' || phase === 'EW_YELLOW' ? 1.8 : 0;

      tl.ewGreen.emissiveIntensity = phase === 'EW_GREEN' ? 1.8 : 0;
      tl.ewYellow.emissiveIntensity = phase === 'EW_YELLOW' ? 1.8 : 0;
      tl.ewRed.emissiveIntensity = phase === 'NS_GREEN' || phase === 'NS_YELLOW' ? 1.8 : 0;
    }
  }

  private updateRailway(dt: number) {
    const rw = this.world.railway;
    let trainSpeed = this.inTrain && (this.trainSpeedBoost || this.effectiveForward > 0.3) ? 32 : 18.5;

    if (rw.dwellTimer > 0) {
      // Allow player aboard to depart immediately by holding Forward/W
      if (this.inTrain && this.effectiveForward > 0.4) {
        rw.dwellTimer = 0;
      } else {
        rw.dwellTimer = Math.max(0, rw.dwellTimer - dt);
        trainSpeed = 0;
      }
    }

    if (trainSpeed > 0) {
      rw.trainDist = (rw.trainDist + trainSpeed * dt) % RAIL_LOOP_LENGTH;

      // Check arrival at any of the 4 multi-city stations
      for (const st of TRAIN_STATIONS) {
        const diff = Math.abs(rw.trainDist - st.loopDist);
        const wrapDiff = Math.min(diff, RAIL_LOOP_LENGTH - diff);
        if (wrapDiff < 1.2 && rw.stoppedAtStationId !== st.id) {
          rw.stoppedAtStationId = st.id;
          rw.dwellTimer = 4.5;
          if (this.inTrain) {
            this.hudState.trainStationName = st.name;
            soundSystem.playTrainHorn();
            this.showNotification(`Tiba di ${st.name} (Berhenti sejenak · Tekan E untuk Turun)`);
          } else if (Math.hypot(this.playerPos.x - st.x, this.playerPos.z - st.z) < 55) {
            soundSystem.playTrainHorn();
          }
          break;
        } else if (wrapDiff > 16 && rw.stoppedAtStationId === st.id) {
          rw.stoppedAtStationId = null;
        }
      }
    }

    // Position articulated locomotive + 2 passenger wagons smoothly along closed loop
    const locoSample = sampleRailAtDist(rw.trainDist);
    const w1Sample = sampleRailAtDist(rw.trainDist - 12.2);
    const w2Sample = sampleRailAtDist(rw.trainDist - 24.4);

    rw.train.loco.position.set(locoSample.x, 0, locoSample.z);
    rw.train.loco.rotation.y = locoSample.yaw;

    rw.train.wagons[0].position.set(w1Sample.x, 0, w1Sample.z);
    rw.train.wagons[0].rotation.y = w1Sample.yaw;

    rw.train.wagons[1].position.set(w2Sample.x, 0, w2Sample.z);
    rw.train.wagons[1].rotation.y = w2Sample.yaw;

    rw.trainX = locoSample.x;
    rw.trainZ = locoSample.z;

    if (this.inTrain) {
      this.playerPos.set(w1Sample.x, 1.65, w1Sample.z);
      this.playerYaw = w1Sample.yaw + Math.PI / 2;
      this.hudState.speedKmh = Math.round(trainSpeed * 3.6);
    }

    // Core City level crossings warning lights & gates when train crosses [-95..75] on Z = -70
    const warningActive =
      (Math.abs(locoSample.z + 70) < 12 && locoSample.x > -105 && locoSample.x < 85) ||
      (Math.abs(w2Sample.z + 70) < 12 && w2Sample.x > -105 && w2Sample.x < 85);

    rw.isGateClosed = warningActive;
    this.hudState.trainWarning = warningActive;

    if (warningActive && Math.abs(this.playerPos.z - rw.railZ) < 42 && Math.abs(this.playerPos.x) < 65) {
      soundSystem.playRailwayBell();
    }

    const phase = Math.floor(performance.now() * 0.0045) % 2;
    rw.warningLights.forEach((wl, idx) => {
      wl.emissiveIntensity = warningActive ? (idx % 2 === phase ? 2.8 : 0.15) : 0.08;
    });

    rw.gateArms.forEach((arm) => {
      const dir = arm.userData.dir || 1;
      const targetRot = warningActive ? 0 : dir * (Math.PI / 2.2);
      arm.rotation.z = THREE.MathUtils.damp(arm.rotation.z, targetRot, 5, dt);
    });
  }

  private updateNPCs(dt: number) {
    // 1. Relocate dynamic infinite-world parked vehicles & pedestrians if far from player
    this.outerRelocateTimer += dt;
    if (this.outerRelocateTimer >= 0.9) {
      this.outerRelocateTimer = 0;

      for (const pv of this.dynamicParkedVehicles) {
        if (pv === this.activeVehicle) continue;
        if (Math.hypot(pv.group.position.x - this.playerPos.x, pv.group.position.z - this.playerPos.z) > 270) {
          const pt = sampleNearbyRoadPoint(this.playerPos.x, this.playerPos.z, 90, 220);
          if (pt) {
            const sideX = pt.x + Math.cos(pt.yaw) * 4.8;
            const sideZ = pt.z - Math.sin(pt.yaw) * 4.8;
            pv.group.position.set(sideX, this.world.getGroundHeight(sideX, sideZ), sideZ);
            pv.group.rotation.y = pt.yaw;
          }
        }
      }
    }

    // 2. Pedestrians (Core + Dynamic Infinite-World)
    for (const ped of this.pedestrians) {
      if (ped.axis === 'z') {
        ped.z += ped.dir * ped.speed * dt;
        if (ped.z > ped.maxBound) ped.dir = -1;
        if (ped.z < ped.minBound) ped.dir = 1;
        ped.rig.root.rotation.y = ped.dir === 1 ? 0 : Math.PI;
      } else {
        ped.x += ped.dir * ped.speed * dt;
        if (ped.x > ped.maxBound) ped.dir = -1;
        if (ped.x < ped.minBound) ped.dir = 1;
        ped.rig.root.rotation.y = ped.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      }

      const distToPlayer = Math.hypot(ped.x - this.playerPos.x, ped.z - this.playerPos.z);
      if (ped.isDynamicOuter && distToPlayer > 240) {
        const pt = sampleNearbyRoadPoint(this.playerPos.x, this.playerPos.z, 60, 200);
        if (pt) {
          ped.x = pt.x + Math.cos(pt.yaw) * 6.2;
          ped.z = pt.z - Math.sin(pt.yaw) * 6.2;
          ped.axis = Math.abs(Math.sin(pt.yaw)) > 0.7 ? 'x' : 'z';
          ped.minBound = (ped.axis === 'x' ? ped.x : ped.z) - 24;
          ped.maxBound = (ped.axis === 'x' ? ped.x : ped.z) + 24;
        }
      }

      const isNearby = distToPlayer < 190;
      ped.rig.root.visible = isNearby;
      if (!isNearby) continue;

      ped.rig.root.position.set(ped.x, this.world.getGroundHeight(ped.x, ped.z), ped.z);

      ped.walkPhase += dt * 7;
      const sw = Math.sin(ped.walkPhase) * 0.45;
      ped.rig.leftLegPivot.rotation.x = sw;
      ped.rig.rightLegPivot.rotation.x = -sw;
      ped.rig.leftArmPivot.rotation.x = -sw * 0.7;
      ped.rig.rightArmPivot.rotation.x = sw * 0.7;
    }

    // 3. NPC Traffic Cars & Motorbikes (Core + Dynamic Curvy-Road Streaming)
    const mainTL = this.world.trafficLights[0];
    const nearbyRoadSegs = getActiveRoadSegmentsNear(this.playerPos.x, this.playerPos.z);

    for (const car of this.npcCars) {
      if (this.activeVehicle === car.vehicle) {
        car.vehicle.group.visible = true;
        continue;
      }

      if (car.resumeCooldown > 0) {
        car.resumeCooldown = Math.max(0, car.resumeCooldown - dt);
        continue;
      }

      const pos = car.vehicle.group.position;
      const distToPlayer = Math.hypot(pos.x - this.playerPos.x, pos.z - this.playerPos.z);

      if (car.isDynamicOuter) {
        // Relocate dynamic outer traffic onto nearby curvy road whenever far from player
        if (distToPlayer > 250) {
          const pt = sampleNearbyRoadPoint(this.playerPos.x, this.playerPos.z, 85, 225);
          if (pt) {
            const flip = Math.random() > 0.5 ? 0 : Math.PI;
            const yaw = pt.yaw + flip;
            pos.set(pt.x + Math.cos(yaw) * 2.4, this.world.getGroundHeight(pt.x, pt.z), pt.z - Math.sin(yaw) * 2.4);
            car.roadYaw = yaw;
            car.vehicle.group.rotation.y = yaw;
          }
        }

        // Yield near player on foot for easy Bonceng
        let speedFactor = 1;
        if (!this.activeVehicle && car.vehicle.hasNpcRider && distToPlayer < 9.5) {
          speedFactor = distToPlayer < 6.0 ? 0 : 0.3;
        } else if (distToPlayer < 6.5) {
          speedFactor = 0;
        }

        // Periodically align smoothly to the nearest road segment going forward
        car.retargetTimer = (car.retargetTimer ?? 0) - dt;
        if (car.retargetTimer <= 0 && nearbyRoadSegs.length > 0) {
          car.retargetTimer = 0.25;
          const curYaw = car.roadYaw ?? car.vehicle.group.rotation.y;
          const fx = Math.sin(curYaw);
          const fz = Math.cos(curYaw);

          let bestSeg: (typeof nearbyRoadSegs)[number] | null = null;
          let bestScore = 9999;
          for (const s of nearbyRoadSegs) {
            const d = Math.hypot(s.mx - pos.x, s.mz - pos.z);
            if (d < 22 && d < bestScore) {
              bestScore = d;
              bestSeg = s;
            }
          }
          if (bestSeg) {
            const dx = bestSeg.bx - bestSeg.ax;
            const dz = bestSeg.bz - bestSeg.az;
            const dot = dx * fx + dz * fz;
            const targetYaw = dot >= 0 ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
            car.roadYaw = targetYaw;
          }
        }

        const targetYaw = car.roadYaw ?? car.vehicle.group.rotation.y;
        let diff = targetYaw - car.vehicle.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        car.vehicle.group.rotation.y += diff * Math.min(1, dt * 4.5);

        const spd = car.speed * speedFactor;
        const hdg = car.vehicle.group.rotation.y;
        pos.x += Math.sin(hdg) * spd * dt;
        pos.z += Math.cos(hdg) * spd * dt;

        const isVisible = distToPlayer < 225;
        car.vehicle.group.visible = isVisible;
        if (!isVisible) continue;

        pos.y = this.world.getGroundHeight(pos.x, pos.z);
        car.vehicle.wheels.forEach((w) => {
          w.rotation.x += spd * dt * 2.0;
        });
        continue;
      }

      // Core City Traffic Light & Crossing Logic
      let shouldStop = false;
      if (mainTL) {
        if (car.axis === 'z' && Math.abs(pos.x) < 16 && (mainTL.phase === 'EW_GREEN' || mainTL.phase === 'EW_YELLOW')) {
          const stopZ = car.dir === 1 ? -11 : 11;
          if (Math.abs(pos.z - stopZ) < 3.5) shouldStop = true;
        } else if (car.axis === 'x' && Math.abs(pos.z) < 16 && (mainTL.phase === 'NS_GREEN' || mainTL.phase === 'NS_YELLOW')) {
          const stopX = car.dir === 1 ? -11 : 11;
          if (Math.abs(pos.x - stopX) < 3.5) shouldStop = true;
        }
      }

      if (this.world.railway.isGateClosed && car.axis === 'z' && Math.abs(pos.x) < 55) {
        const stopRailZ = car.dir === 1 ? -78 : -62;
        if (Math.abs(pos.z - stopRailZ) < 4.5) shouldStop = true;
      }

      let speedFactor = 1;
      if (!this.activeVehicle && car.vehicle.hasNpcRider && distToPlayer < 9.5) {
        if (distToPlayer < 6.0) shouldStop = true;
        else speedFactor = 0.32;
      } else if (distToPlayer < 6.5) {
        shouldStop = true;
      }

      const currentSpeed = shouldStop ? 0 : car.speed * speedFactor;
      if (car.axis === 'z') {
        pos.z += car.dir * currentSpeed * dt;
        if (pos.z > car.maxPos) pos.z = car.minPos;
        if (pos.z < car.minPos) pos.z = car.maxPos;
        car.vehicle.group.rotation.y = car.dir === 1 ? 0 : Math.PI;
      } else {
        pos.x += car.dir * currentSpeed * dt;
        if (pos.x > car.maxPos) pos.x = car.minPos;
        if (pos.x < car.minPos) pos.x = car.maxPos;
        car.vehicle.group.rotation.y = car.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      }

      const isVisible = distToPlayer < 210;
      car.vehicle.group.visible = isVisible;
      if (!isVisible) continue;

      pos.y = this.world.getGroundHeight(pos.x, pos.z);
      car.vehicle.wheels.forEach((w) => {
        w.rotation.x += currentSpeed * dt * 2.0;
      });
    }
  }

  private updateDayNightAndWater(dt: number, elapsed: number) {
    this.world.waterMesh.position.y = 0.04 + Math.sin(elapsed * 1.8) * 0.012;
    if (this.playerRig.bobber.visible) {
      const biteBob = this.hudState.fishingState === 'biting' ? Math.sin(elapsed * 22) * 0.12 : Math.sin(elapsed * 3.5) * 0.03;
      this.playerRig.bobber.position.y = 0.12 + biteBob;
    }

    // Wrap volumetric clouds dynamically around player position so infinite sky always has clouds
    this.world.clouds.children.forEach((c, i) => {
      c.position.x += dt * (0.9 + (i % 3) * 0.35);
      if (c.position.x - this.playerPos.x > 780) c.position.x = this.playerPos.x - 780;
      if (c.position.x - this.playerPos.x < -780) c.position.x = this.playerPos.x + 780;
      if (c.position.z - this.playerPos.z > 780) c.position.z = this.playerPos.z - 780;
      if (c.position.z - this.playerPos.z < -780) c.position.z = this.playerPos.z + 780;
    });

    const timeSpeed = this.saveData.settings.timeSpeed;
    this.hudState.timeOfDay = (this.hudState.timeOfDay + dt * 0.12 * timeSpeed) % 24;
    const hour = this.hudState.timeOfDay;

    const dayAngle = ((hour - 6) / 24) * Math.PI * 2;
    const sunElevation = Math.sin(dayAngle);
    const dayFactor = THREE.MathUtils.clamp((sunElevation + 0.2) / 1.2, 0.08, 1.0);

    const nightColor = new THREE.Color(0x0b132b);
    const sunsetColor = new THREE.Color(0xf97316);
    const noonColor = new THREE.Color(0x7dd3fc);

    const skyColor = new THREE.Color();
    if (sunElevation > 0.25) {
      skyColor.lerpColors(sunsetColor, noonColor, Math.min(1, (sunElevation - 0.25) * 1.5));
    } else if (sunElevation > -0.2) {
      skyColor.lerpColors(nightColor, sunsetColor, (sunElevation + 0.2) / 0.45);
    } else {
      skyColor.copy(nightColor);
    }

    this.scene.background = skyColor;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(skyColor);
    }

    this.sunLight.intensity = dayFactor * 1.9;
    this.sunLight.position.set(
      this.playerPos.x + Math.cos(dayAngle) * 85,
      Math.max(15, Math.sin(dayAngle) * 95),
      this.playerPos.z + 45
    );
    this.sunLight.target.position.copy(this.playerPos);
    this.sunLight.target.updateMatrixWorld();
    this.hemiLight.intensity = 0.25 + dayFactor * 0.55;

    const isNight = hour < 6.2 || hour > 18.2;
    this.world.streetLightBulbs.forEach((b) => {
      b.emissiveIntensity = isNight ? 2.2 : 0.2;
    });
  }

  private checkLocationMissionsAndPrompts(dt: number) {
    if (this.hudState.fishingState === 'waiting') {
      this.fishingTimer -= dt;
      if (this.fishingTimer <= 0) {
        this.hudState.fishingState = 'biting';
        this.fishingTimer = 2.8;
        soundSystem.playFishBite();
        this.emitHUD();
      }
    } else if (this.hudState.fishingState === 'biting') {
      this.fishingTimer -= dt;
      if (this.fishingTimer <= 0) {
        this.showNotification('Ikan lepas karena terlambat menarik pancing! Coba lempar lagi.');
        this.cancelFishing();
      }
    }

    if (this.notificationTimer > 0) {
      this.notificationTimer -= dt;
      if (this.notificationTimer <= 0) {
        this.hudState.notification = null;
        this.emitHUD();
      }
    }

    if (this.saveData.missionsActive) {
      if (Math.hypot(this.playerPos.x - 68, this.playerPos.z - 22) < 14) {
        this.advanceMission('m_lake', 1);
      }
      if (Math.abs(this.playerPos.x - 60) < 7 && Math.abs(this.playerPos.z - -40) < 12 && this.playerPos.y > 2.5) {
        this.advanceMission('m_bridge', 1);
      }
      if (Math.abs(this.playerPos.z - -70) < 3.5 && Math.abs(this.playerPos.x) < 48) {
        this.advanceMission('m_railway', 1);
      }
    }

    let prompt: string | null = null;
    let actionType: string | null = null;
    let canEnter = false;
    let canFish = false;

    if (this.inTrain) {
      prompt = 'Sedang Naik Kereta Wisata · Tekan E untuk Turun';
      actionType = 'train_ride';
      this.hudState.nearbyPrompt = prompt;
      this.hudState.nearbyActionType = actionType;
      this.hudState.canEnterVehicle = false;
      this.hudState.canFish = false;
      return;
    }

    // Check active Courier / Driver pickup or dropoff target first
    if (this.saveData.courierJobActive && this.activeCourierJob) {
      const target = this.activeCourierJob.pickedUp ? this.activeCourierJob.dropoffPos : this.activeCourierJob.pickupPos;
      if (Math.hypot(this.playerPos.x - target.x, this.playerPos.z - target.z) <= 13) {
        prompt = this.activeCourierJob.pickedUp
          ? `Tekan (E) Selesaikan Pengantaran di ${this.activeCourierJob.dropoffLabel} (+$${this.activeCourierJob.reward})`
          : `Tekan (E) Ambil Muatan Kurir di ${this.activeCourierJob.pickupLabel}`;
        actionType = 'courier';
      }
    }

    if (!prompt && !this.activeVehicle) {
      const rw = this.world.railway;
      if (Math.hypot(this.playerPos.x - rw.trainX, this.playerPos.z - rw.trainZ) < 16) {
        prompt = 'Kereta Wisata - Tekan (E) untuk Naik Kereta';
        actionType = 'train_station';
      }
    }

    if (!prompt) {
      const zone = this.findNearestZone(this.playerPos.x, this.playerPos.z);
      if (zone) {
        prompt = zone.label;
        actionType = zone.type;
        if (zone.type === 'fishing') canFish = true;
      }
    }

    if (!this.activeVehicle) {
      const car = this.findNearestVehicle(this.playerPos.x, this.playerPos.z, 5.2);
      if (car) {
        canEnter = true;
        if (!prompt) {
          if (car.hasOpenCabin && car.hasNpcRider) {
            prompt = `Tekan INTERAKSI (E) untuk Bonceng ${car.name} (Kamu yang Kontrol)`;
          } else if (car.hasOpenCabin) {
            prompt = `Tekan INTERAKSI (E) untuk Naik ${car.name}`;
          } else {
            prompt = `Tekan INTERAKSI (E) untuk Mengemudi ${car.name}`;
          }
          actionType = 'vehicle';
        }
      }
      const distToLake = Math.hypot(this.playerPos.x - 92, this.playerPos.z - 20);
      const atBeach = this.playerPos.z >= 115 && this.playerPos.z <= 145 && Math.abs(this.playerPos.x) <= 85;
      if (distToLake <= 46 || atBeach || isNearProceduralLake(this.playerPos.x, this.playerPos.z)) {
        canFish = true;
      }
    } else {
      canEnter = true;
    }

    this.hudState.nearbyPrompt = prompt;
    this.hudState.nearbyActionType = actionType;
    this.hudState.canEnterVehicle = canEnter;
    this.hudState.canFish = canFish;
  }

  private emitHUD() {
    this.onStateUpdate({ ...this.hudState });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const elapsed = this.clock.getElapsedTime();

      if (this.hudState.started && !this.hudState.paused) {
        this.syncInputFromKeyboard();
        if (!this.inTrain) {
          if (this.activeVehicle) {
            this.updateActiveVehicle(dt);
          } else {
            this.updatePlayer(dt);
          }
        }

        // Infinite Minecraft-style Chunk Streaming around player (or riding train)
        this.world.chunkManager.update(this.playerPos.x, this.playerPos.z);

        this.updateCamera(dt);
        this.updateTrafficLights(dt);
        this.updateRailway(dt);
        this.updateNPCs(dt);
        this.updateDayNightAndWater(dt, elapsed);
        this.checkLocationMissionsAndPrompts(dt);

        if (!this.inTrain) {
          this.hudState.speedKmh = this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6) : 0;
        }
        if (this.activeVehicle) {
          this.hudState.fuel = Math.round(this.activeVehicle.fuel);
          this.hudState.vehicleHealth = Math.round(this.activeVehicle.health);
        }
        this.hudState.playerPos = {
          x: Number(this.playerPos.x.toFixed(1)),
          z: Number(this.playerPos.z.toFixed(1)),
          rot: this.playerYaw,
        };
        this.hudState.trainPos = {
          x: Number(this.world.railway.trainX.toFixed(1)),
          z: Number(this.world.railway.trainZ.toFixed(1)),
        };

        this.hudSyncTimer += dt;
        if (this.hudSyncTimer >= 0.04) {
          this.hudSyncTimer = 0;
          this.emitHUD();
        }
      } else if (!this.hudState.started) {
        this.world.chunkManager.update(this.playerPos.x, this.playerPos.z);
        this.camYaw += dt * 0.18;
        this.updateCamera(dt);
        this.updateTrafficLights(dt);
        this.updateRailway(dt);
        this.updateNPCs(dt);
        this.updateDayNightAndWater(dt, elapsed);
      }

      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    soundSystem.stopEngine();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    if (this.renderer) {
      this.renderer.dispose();
    }
  }
}
