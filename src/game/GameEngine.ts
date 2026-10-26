import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CameraMode,
  ColliderBox,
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
}

interface NPCCar {
  vehicle: VehicleInstance;
  laneXOrZ: number;
  axis: 'x' | 'z';
  dir: 1 | -1;
  speed: number;
}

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

  // Player & Vehicles
  private playerRig!: CharacterRig;
  private playerPos = new THREE.Vector3(0, 0, 14);
  private playerVelY = 0;
  private playerYaw = 0;
  private isGrounded = true;
  private walkAnimTime = 0;
  private distanceWalked = 0;

  private vehicles: VehicleInstance[] = [];
  private activeVehicle: VehicleInstance | null = null;

  // NPCs
  private pedestrians: NPCPedestrian[] = [];
  private npcCars: NPCCar[] = [];

  // Camera
  private camYaw = 0;
  private camPitch = 0.38;
  private cameraMode: CameraMode = 'third_person';

  // Input State (shared between Keyboard & Mobile Touch)
  public input = {
    forward: 0, // -1 to 1
    right: 0, // -1 to 1
    jump: false,
    sprint: false,
    brake: false,
  };
  private keys: Record<string, boolean> = {};

  // Simulation Timers & State
  private clock = new THREE.Clock();
  private trafficTimer = 0;
  private trainCycleTimer = 0;
  private fishingTimer = 0;
  private notificationTimer = 0;
  private hudSyncTimer = 0;

  private saveData: SaveData;
  private missions: Mission[];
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
      activeVehicleName: '',
      cameraMode: 'third_person',
      timeOfDay: 10.5, // 10:30 AM bright daylight
      nearbyPrompt: null,
      nearbyActionType: null,
      canEnterVehicle: false,
      canFish: false,
      fishingState: 'idle',
      lastCaughtFish: null,
      inventory: this.saveData.inventory,
      missions: this.missions,
      activeMission: this.getFirstIncompleteMission(),
      notification: null,
      hasDeliveryPackage: this.saveData.hasDeliveryPackage,
      playerPos: { x: 0, z: 14, rot: 0 },
      trainWarning: false,
      ownedVehicles: this.saveData.ownedVehicles,
      activeModal: 'none',
      dockCollapsed: false,
      webglError: null,
    };

    this.initThree();
  }

  private getFirstIncompleteMission(): Mission | null {
    return this.missions.find((m) => !m.completed) || this.missions[this.missions.length - 1] || null;
  }

  private initThree() {
    // Software WebGL Guard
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
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.saveData.settings.graphicsQuality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7dd3fc);
    this.scene.fog = new THREE.FogExp2(0x7dd3fc, 0.0048);

    this.camera = new THREE.PerspectiveCamera(
      62,
      (this.container.clientWidth || window.innerWidth) / (this.container.clientHeight || window.innerHeight),
      0.2,
      260
    );

    // Studio Environment Reflection via RoomEnvironment
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // Warm Key Light + Cool Hemisphere Light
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

    // Build Open World City, Lake, Bridge, Railway
    this.world = buildOpenWorld(this.scene);

    // Create Player Character
    this.playerRig = createBlockyCharacter(0x2563eb, 0x1e293b, 0xfcd34d, true);
    this.playerRig.root.position.copy(this.playerPos);
    this.scene.add(this.playerRig.root);
    this.scene.add(this.playerRig.bobber);

    // Spawn Playable Vehicles in the City
    this.spawnPlayableVehicles();

    // Spawn NPC Pedestrians & Traffic Cars
    this.spawnCitySimulation();

    // Pre-warm shaders if hardware GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHUD();
    this.startLoop();
  }

  private spawnPlayableVehicles() {
    const initialSpawns: { type: VehicleType; x: number; z: number; rot: number; color?: number }[] = [
      { type: 'sedan', x: -10, z: 12, rot: 0, color: 0x2563eb },
      { type: 'sport', x: 14, z: 46, rot: Math.PI / 2, color: 0xef4444 },
      { type: 'suv', x: 48, z: 16, rot: Math.PI, color: 0x10b981 },
      { type: 'pickup', x: -28, z: -12, rot: -Math.PI / 2, color: 0xf59e0b },
      { type: 'motorbike', x: 10, z: 14, rot: -0.4, color: 0x06b6d4 },
      { type: 'jetski', x: 8, z: 133, rot: Math.PI, color: 0x06b6d4 },
    ];

    initialSpawns.forEach((sp, i) => {
      const v = createVehicleMesh(sp.type, sp.color, String(i));
      const y = this.world.getGroundHeight(sp.x, sp.z);
      v.group.position.set(sp.x, y, sp.z);
      v.group.rotation.y = sp.rot;
      this.scene.add(v.group);
      this.vehicles.push(v);
    });
  }

  private spawnCitySimulation() {
    // 8 NPC Pedestrians walking along sidewalks
    const shirtPalette = [0xec4899, 0x8b5cf6, 0x14b8a6, 0xf97316, 0xeab308, 0x06b6d4];
    const pedRoutes: { x: number; z: number; axis: 'x' | 'z'; min: number; max: number }[] = [
      { x: -7.2, z: -20, axis: 'z', min: -55, max: 55 },
      { x: 7.2, z: 15, axis: 'z', min: -55, max: 55 },
      { x: -47.2, z: 10, axis: 'z', min: -50, max: 50 },
      { x: 47.2, z: -10, axis: 'z', min: -50, max: 50 },
      { x: 0, z: 7.2, axis: 'x', min: -55, max: 55 },
      { x: 20, z: -7.2, axis: 'x', min: -55, max: 55 },
      { x: -15, z: 47.2, axis: 'x', min: -50, max: 50 },
      { x: 72, z: 20, axis: 'x', min: 66, max: 82 }, // On the lake pier
    ];

    pedRoutes.forEach((route, idx) => {
      const rig = createBlockyCharacter(
        shirtPalette[idx % shirtPalette.length],
        0x334155,
        0xfde68a,
        false
      );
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
        speed: 2.2 + (idx % 3) * 0.35,
        walkPhase: idx * 1.3,
      });
    });

    // NPC Traffic Cars obeying Traffic Lights, Railway Crossing, and Ring Road
    const npcConfigs: { type: VehicleType; lane: number; axis: 'x' | 'z'; pos: number; dir: 1 | -1; color: number }[] = [
      { type: 'sedan', lane: -3.2, axis: 'z', pos: -50, dir: 1, color: 0x64748b },
      { type: 'suv', lane: 3.2, axis: 'z', pos: 50, dir: -1, color: 0x0284c7 },
      { type: 'pickup', lane: -37.2, axis: 'z', pos: 30, dir: -1, color: 0xd97706 },
      { type: 'sedan', lane: 3.2, axis: 'x', pos: -55, dir: 1, color: 0x7c3aed },
      // Ring highway patrol vehicles
      { type: 'sport', lane: -105, axis: 'z', pos: -40, dir: 1, color: 0xef4444 },
      { type: 'suv', lane: 105, axis: 'z', pos: 40, dir: -1, color: 0x10b981 },
      { type: 'sedan', lane: 105, axis: 'x', pos: -30, dir: 1, color: 0x3b82f6 },
      { type: 'pickup', lane: -105, axis: 'x', pos: 30, dir: -1, color: 0xf59e0b },
    ];

    npcConfigs.forEach((cfg, idx) => {
      const v = createVehicleMesh(cfg.type, cfg.color, `npc_${idx}`);
      v.driverDummy.visible = true;
      const x = cfg.axis === 'z' ? cfg.lane : cfg.pos;
      const z = cfg.axis === 'z' ? cfg.pos : cfg.lane;
      v.group.position.set(x, 0, z);
      v.group.rotation.y = cfg.axis === 'z' ? (cfg.dir === 1 ? 0 : Math.PI) : cfg.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      this.scene.add(v.group);
      this.npcCars.push({
        vehicle: v,
        laneXOrZ: cfg.lane,
        axis: cfg.axis,
        dir: cfg.dir,
        speed: 10.5,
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
    this.hudState.money = this.saveData.money;
    this.hudState.inventory = this.saveData.inventory;
    this.hudState.ownedVehicles = this.saveData.ownedVehicles;
    this.hudState.missions = this.missions;
    this.hudState.activeMission = this.getFirstIncompleteMission();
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

    // Spawn or teleport vehicle near player
    let v = this.vehicles.find((veh) => veh.type === type);
    if (!v) {
      v = createVehicleMesh(type, spec.color, 'custom');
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

    // 1. If currently fishing and fish is biting -> reel in!
    if (this.hudState.fishingState === 'biting') {
      this.catchFishNow();
      return;
    }
    if (this.hudState.fishingState !== 'idle') {
      this.cancelFishing();
      return;
    }

    // 2. Check interactive zones first (Gas station, Workshop, Fish Market, Delivery, Secret)
    const actorPos = this.activeVehicle ? this.activeVehicle.group.position : this.playerPos;
    const zone = this.findNearestZone(actorPos.x, actorPos.z);

    if (zone && zone.type !== 'fishing') {
      this.handleZoneInteraction(zone);
      return;
    }

    // 3. Enter or Exit Vehicle
    if (this.activeVehicle) {
      this.exitVehicle();
      return;
    }

    const nearestCar = this.findNearestVehicle(this.playerPos.x, this.playerPos.z, 4.8);
    if (nearestCar) {
      this.enterVehicle(nearestCar);
      return;
    }

    // 4. If at fishing dock, start fishing
    if (zone && zone.type === 'fishing') {
      this.triggerFishingAction();
    }
  }

  private handleZoneInteraction(zone: InteractZone) {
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
    vehicle.driverDummy.visible = true;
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
    v.driverDummy.visible = false;
    soundSystem.stopEngine();

    // Place character safely to the left side of the vehicle
    const angle = v.group.rotation.y;
    const safeOffsetX = Math.cos(angle) * (v.halfWidth + 1.1);
    const safeOffsetZ = -Math.sin(angle) * (v.halfWidth + 1.1);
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
    this.hudState.speedKmh = 0;
    this.emitHUD();
  }

  public triggerFishingAction() {
    if (!this.hudState.started || this.hudState.paused) return;
    if (this.activeVehicle) {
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

    // Verify proximity to Lake Pier, Lake Shore, or Southern Beach Pier / Shore
    const distToLake = Math.hypot(this.playerPos.x - 92, this.playerPos.z - 20);
    const onDock = this.playerPos.x >= 64 && this.playerPos.x <= 88 && Math.abs(this.playerPos.z - 22) <= 10;
    const onBeach = this.playerPos.z >= 115 && Math.abs(this.playerPos.x) <= 85;

    if (!onDock && distToLake > 48 && !onBeach) {
      this.showNotification('Berjalanlah ke tepi danau atau pantai selatan untuk memancing!');
      return;
    }

    if (onBeach) {
      // Face South towards the ocean
      this.playerYaw = 0;
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.fishingRod.visible = true;
      this.playerRig.rightArmPivot.rotation.x = -0.85;

      const bobX = this.playerPos.x;
      const bobZ = Math.min(143, this.playerPos.z + 6.0);
      this.playerRig.bobber.position.set(bobX, 0.08, bobZ);
      this.playerRig.bobber.visible = true;
    } else {
      // Orient character towards the lake center (95, 22)
      this.playerYaw = Math.atan2(95 - this.playerPos.x, 22 - this.playerPos.z);
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.fishingRod.visible = true;
      this.playerRig.rightArmPivot.rotation.x = -0.85;

      // Place bobber in water ahead of player
      const bobX = this.playerPos.x + Math.sin(this.playerYaw) * 6.5;
      const bobZ = this.playerPos.z + Math.cos(this.playerYaw) * 6.5;
      this.playerRig.bobber.position.set(bobX, 0.22, bobZ);
      this.playerRig.bobber.visible = true;
    }

    soundSystem.playSplash();
    this.hudState.fishingState = 'waiting';
    this.hudState.lastCaughtFish = null;
    // Wait 2.5 to 4.8 seconds for fish bite
    this.fishingTimer = 2.5 + Math.random() * 2.3;
    this.emitHUD();
  }

  private catchFishNow() {
    // Pick fish weighted by rarity
    const roll = Math.random();
    let template = FISH_CATALOG[0];
    if (roll > 0.92) template = FISH_CATALOG[4]; // Ikan Langka
    else if (roll > 0.76) template = FISH_CATALOG[3]; // Ikan Mas
    else if (roll > 0.52) template = FISH_CATALOG[2]; // Ikan Lele
    else if (roll > 0.25) template = FISH_CATALOG[1]; // Ikan Nila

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
    // Keep within map perimeter (-148 to +148)
    if (x < -148 || x > 148 || z < -148 || z > 148) return true;

    for (const box of this.world.colliders) {
      if (
        x + radius > box.minX &&
        x - radius < box.maxX &&
        z + radius > box.minZ &&
        z - radius < box.maxZ
      ) {
        return true;
      }
    }

    // Closed railway crossing barrier check
    if (this.world.railway.isGateClosed) {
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

    // Combine keyboard with touch joystick if keyboard is pressed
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
      // Check if player moves away to cancel fishing
      if (Math.abs(this.effectiveForward) > 0.2 || Math.abs(this.effectiveRight) > 0.2) {
        this.cancelFishing();
      } else {
        return;
      }
    }

    const moveSpeed = this.effectiveSprint ? 10.5 : 6.2;
    const hasMoveInput = Math.abs(this.effectiveForward) > 0.05 || Math.abs(this.effectiveRight) > 0.05;

    if (hasMoveInput) {
      // Move relative to camera yaw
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

      // Smoothly turn character toward movement direction
      const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 12);

      // Swing arms & legs animation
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
      // Damp limbs back to rest pose
      this.playerRig.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.leftLegPivot.rotation.x, 0, 10, dt);
      this.playerRig.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.rightLegPivot.rotation.x, 0, 10, dt);
      this.playerRig.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.leftArmPivot.rotation.x, 0, 10, dt);
      this.playerRig.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.rightArmPivot.rotation.x, 0, 10, dt);
    }

    // Jump & Gravity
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

    // Fuel consumption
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
      // Natural rolling friction
      v.speed = THREE.MathUtils.damp(v.speed, 0, 1.8, dt);
    }

    // Steering angle & wheel pivot animation
    v.steering = THREE.MathUtils.damp(v.steering, steerInput * 0.55, 8, dt);
    v.frontWheelPivots.forEach((p) => {
      p.rotation.y = v.steering;
    });

    // Brake light glow
    const brakingNow = this.effectiveBrake || (throttle < -0.1 && v.speed > 1);
    v.brakeLights.forEach((bm) => {
      bm.emissiveIntensity = brakingNow ? 2.2 : 0.25;
    });

    // Turn vehicle proportionally to speed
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
      // Jetski operates strictly in the southern coastal water:
      // Z must be in [124, 146.2], X must be in [-91, 91]
      // "mai jetski pantai tapi tidak bisa ketengah krena mapnya membatasi"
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
      // Land vehicles cannot plunge into the deep coastal water
      if (nextZ > 123 && Math.abs(nextX) < 100) {
        blocked = true;
      } else {
        blocked = this.checkCollision(nextX, nextZ, v.halfWidth);
      }
    }

    if (!blocked) {
      v.group.position.x = nextX;
      v.group.position.z = nextZ;
    } else {
      // Collision rebound & slight vehicle health reduction
      if (Math.abs(v.speed) > 6) {
        v.health = Math.max(15, v.health - Math.abs(v.speed) * 0.6);
      }
      v.speed = -v.speed * 0.32;
    }

    let groundY = this.world.getGroundHeight(v.group.position.x, v.group.position.z);
    if (isWaterVehicle) {
      // Natural water bobbing sensation
      const waterBob = Math.sin(Date.now() * 0.005) * 0.05 + Math.min(0.08, Math.abs(v.speed) * 0.003);
      groundY = 0.04 + waterBob;
    }
    v.group.position.y = THREE.MathUtils.damp(v.group.position.y, groundY, 14, dt);

    // Subtle body pitch & roll suspension
    const targetPitch = -throttle * 0.035;
    const targetRoll = -steerInput * (v.speed / v.maxSpeed) * 0.065;
    v.bodyGroup.rotation.x = THREE.MathUtils.damp(v.bodyGroup.rotation.x, targetPitch, 8, dt);
    v.bodyGroup.rotation.z = THREE.MathUtils.damp(v.bodyGroup.rotation.z, targetRoll, 8, dt);

    // Spin wheels
    const wheelSpin = v.speed * dt * 2.2;
    v.wheels.forEach((w) => {
      w.rotation.x += wheelSpin;
    });

    // Keep player position synced with vehicle for mission checks & minimap
    this.playerPos.copy(v.group.position);
    this.playerYaw = v.group.rotation.y;

    // Auto-follow camera yaw gently behind car when moving
    if (Math.abs(v.speed) > 2.0) {
      let angleDiff = v.group.rotation.y - this.camYaw;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      this.camYaw += angleDiff * dt * 2.4;
    }

    soundSystem.updateEngine(v.speed / v.maxSpeed, brakingNow);
  }

  private updateCamera(dt: number) {
    const targetObjPos = this.activeVehicle ? this.activeVehicle.group.position : this.playerPos;

    if (this.activeVehicle && this.cameraMode === 'hood') {
      const heading = this.activeVehicle.group.rotation.y;
      _desiredCamPos.set(
        targetObjPos.x + Math.sin(heading) * 0.8,
        targetObjPos.y + 1.65,
        targetObjPos.z + Math.cos(heading) * 0.8
      );
      _camTarget.set(
        targetObjPos.x + Math.sin(heading) * 18,
        targetObjPos.y + 1.4,
        targetObjPos.z + Math.cos(heading) * 18
      );
      this.camera.position.lerp(_desiredCamPos, Math.min(1, dt * 16));
      this.camera.lookAt(_camTarget);
      return;
    }

    const dist = this.activeVehicle
      ? this.cameraMode === 'far_chase'
        ? 13.5
        : 9.2
      : this.cameraMode === 'far_chase'
      ? 9.5
      : 6.4;

    const heightOffset = this.activeVehicle ? 2.1 : 1.65;
    _camTarget.set(targetObjPos.x, targetObjPos.y + heightOffset, targetObjPos.z);

    const horizDist = dist * Math.cos(this.camPitch);
    const vertDist = dist * Math.sin(this.camPitch);

    _camOffset.set(
      -Math.sin(this.camYaw) * horizDist,
      vertDist,
      -Math.cos(this.camYaw) * horizDist
    );

    _desiredCamPos.copy(_camTarget).add(_camOffset);

    // Clamp camera height so it never clips under terrain or bridge
    const minGroundAtCam = this.world.getGroundHeight(_desiredCamPos.x, _desiredCamPos.z) + 0.85;
    if (_desiredCamPos.y < minGroundAtCam) {
      _desiredCamPos.y = minGroundAtCam;
    }

    // Smooth exponential damping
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
    // 26-second train schedule cycle
    const prevCycle = this.trainCycleTimer;
    this.trainCycleTimer = (this.trainCycleTimer + dt) % 26;
    const c = this.trainCycleTimer;

    const rw = this.world.railway;
    // Warning starts at 4s, train passes from 6s to 18s, gates open at 19s
    const warningActive = c >= 4 && c <= 19;
    rw.isGateClosed = warningActive;
    this.hudState.trainWarning = warningActive;

    // Sound train horn right as train approaches at 5.5s
    if (prevCycle < 5.5 && c >= 5.5) {
      if (Math.abs(this.playerPos.z - rw.railZ) < 65) {
        soundSystem.playTrainHorn();
      }
    }

    if (warningActive && Math.abs(this.playerPos.z - rw.railZ) < 42) {
      soundSystem.playRailwayBell();
    }

    // Flash red crossing lights
    const flashOn = warningActive && Math.floor(c * 4) % 2 === 0;
    rw.warningLights.forEach((wl) => {
      wl.emissiveIntensity = flashOn ? 2.4 : 0.1;
    });

    // Animate gate arms smoothly between vertical (open) and horizontal (closed)
    rw.gateArms.forEach((arm) => {
      const dir = arm.userData.dir || 1;
      const targetRot = warningActive ? 0 : dir * (Math.PI / 2.2);
      arm.rotation.z = THREE.MathUtils.damp(arm.rotation.z, targetRot, 5, dt);
    });

    // Move train across X from -160 to +160 during [5, 19]
    if (c >= 5 && c <= 19) {
      const progress = (c - 5) / 14;
      rw.trainX = -160 + progress * 320;
      rw.train.position.x = rw.trainX;
      rw.train.visible = true;
    } else {
      rw.train.visible = false;
      rw.trainX = -180;
    }
  }

  private updateNPCs(dt: number) {
    // Pedestrians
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

      ped.rig.root.position.set(
        ped.x,
        this.world.getGroundHeight(ped.x, ped.z),
        ped.z
      );

      ped.walkPhase += dt * 7;
      const sw = Math.sin(ped.walkPhase) * 0.45;
      ped.rig.leftLegPivot.rotation.x = sw;
      ped.rig.rightLegPivot.rotation.x = -sw;
      ped.rig.leftArmPivot.rotation.x = -sw * 0.7;
      ped.rig.rightArmPivot.rotation.x = sw * 0.7;
    }

    // NPC Traffic Cars
    const mainTL = this.world.trafficLights[0];
    for (const car of this.npcCars) {
      const pos = car.vehicle.group.position;
      let shouldStop = false;

      // Stop for red traffic light at central intersection
      if (mainTL) {
        if (car.axis === 'z' && (mainTL.phase === 'EW_GREEN' || mainTL.phase === 'EW_YELLOW')) {
          const stopZ = car.dir === 1 ? -11 : 11;
          if (Math.abs(pos.z - stopZ) < 3.5) shouldStop = true;
        } else if (car.axis === 'x' && (mainTL.phase === 'NS_GREEN' || mainTL.phase === 'NS_YELLOW')) {
          const stopX = car.dir === 1 ? -11 : 11;
          if (Math.abs(pos.x - stopX) < 3.5) shouldStop = true;
        }
      }

      // Stop for closed railway crossing at Z = -70
      if (this.world.railway.isGateClosed && car.axis === 'z') {
        const stopRailZ = car.dir === 1 ? -78 : -62;
        if (Math.abs(pos.z - stopRailZ) < 4.5) shouldStop = true;
      }

      // Stop if player or player car is directly in front
      const distToPlayer = Math.hypot(pos.x - this.playerPos.x, pos.z - this.playerPos.z);
      if (distToPlayer < 6.5) shouldStop = true;

      const currentSpeed = shouldStop ? 0 : car.speed;
      if (car.axis === 'z') {
        pos.z += car.dir * currentSpeed * dt;
        if (pos.z > 118) pos.z = -118;
        if (pos.z < -118) pos.z = 118;
      } else {
        pos.x += car.dir * currentSpeed * dt;
        if (pos.x > 118) pos.x = -118;
        if (pos.x < -118) pos.x = 118;
      }

      car.vehicle.wheels.forEach((w) => {
        w.rotation.x += currentSpeed * dt * 2.0;
      });
    }
  }

  private updateDayNightAndWater(dt: number, elapsed: number) {
    // Gentle water wave motion kept safely below ground/road level
    this.world.waterMesh.position.y = 0.04 + Math.sin(elapsed * 1.8) * 0.012;
    if (this.playerRig.bobber.visible) {
      const biteBob = this.hudState.fishingState === 'biting' ? Math.sin(elapsed * 22) * 0.12 : Math.sin(elapsed * 3.5) * 0.03;
      this.playerRig.bobber.position.y = 0.12 + biteBob;
    }

    // Drift clouds slowly
    this.world.clouds.children.forEach((c, i) => {
      c.position.x += dt * (0.8 + (i % 3) * 0.3);
      if (c.position.x > 160) c.position.x = -160;
    });

    // Day-Night Cycle (advances smoothly)
    const timeSpeed = this.saveData.settings.timeSpeed;
    this.hudState.timeOfDay = (this.hudState.timeOfDay + dt * 0.12 * timeSpeed) % 24;
    const hour = this.hudState.timeOfDay;

    // Calculate daylight factor (0 = midnight, 1 = noon)
    const dayAngle = ((hour - 6) / 24) * Math.PI * 2;
    const sunElevation = Math.sin(dayAngle);
    const dayFactor = THREE.MathUtils.clamp((sunElevation + 0.2) / 1.2, 0.08, 1.0);

    // Sky & Fog colors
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
      Math.cos(dayAngle) * 85,
      Math.max(15, Math.sin(dayAngle) * 95),
      45
    );
    this.hemiLight.intensity = 0.25 + dayFactor * 0.55;

    // Turn on streetlamps at dusk/night
    const isNight = hour < 6.2 || hour > 18.2;
    this.world.streetLightBulbs.forEach((b) => {
      b.emissiveIntensity = isNight ? 2.2 : 0.2;
    });
  }

  private checkLocationMissionsAndPrompts(dt: number) {
    // Fishing timer update
    if (this.hudState.fishingState === 'waiting') {
      this.fishingTimer -= dt;
      if (this.fishingTimer <= 0) {
        this.hudState.fishingState = 'biting';
        this.fishingTimer = 2.8; // Window to press button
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

    // Notification fade timer
    if (this.notificationTimer > 0) {
      this.notificationTimer -= dt;
      if (this.notificationTimer <= 0) {
        this.hudState.notification = null;
        this.emitHUD();
      }
    }

    // Location-based mission checks
    // 1. Lake Dock arrival (68, 22)
    if (Math.hypot(this.playerPos.x - 68, this.playerPos.z - 22) < 14) {
      this.advanceMission('m_lake', 1);
    }
    // 2. Elevated Bridge crossing (60, -40)
    if (Math.abs(this.playerPos.x - 60) < 7 && Math.abs(this.playerPos.z - -40) < 12 && this.playerPos.y > 2.5) {
      this.advanceMission('m_bridge', 1);
    }
    // 3. Railway crossing (Z around -70)
    if (Math.abs(this.playerPos.z - -70) < 3.5 && Math.abs(this.playerPos.x) < 48) {
      this.advanceMission('m_railway', 1);
    }

    // Nearby prompt detection
    let prompt: string | null = null;
    let actionType: string | null = null;
    let canEnter = false;
    let canFish = false;

    const zone = this.findNearestZone(this.playerPos.x, this.playerPos.z);
    if (zone) {
      prompt = zone.label;
      actionType = zone.type;
      if (zone.type === 'fishing') canFish = true;
    }

    if (!this.activeVehicle) {
      const car = this.findNearestVehicle(this.playerPos.x, this.playerPos.z, 4.8);
      if (car) {
        canEnter = true;
        if (!prompt) {
          prompt = `Tekan INTERAKSI (E) untuk Mengemudi ${car.name}`;
          actionType = 'vehicle';
        }
      }
      const distToLake = Math.hypot(this.playerPos.x - 92, this.playerPos.z - 20);
      const atBeach = this.playerPos.z >= 115 && Math.abs(this.playerPos.x) <= 85;
      if (distToLake <= 46 || atBeach) canFish = true;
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
        if (this.activeVehicle) {
          this.updateActiveVehicle(dt);
        } else {
          this.updatePlayer(dt);
        }
        this.updateCamera(dt);
        this.updateTrafficLights(dt);
        this.updateRailway(dt);
        this.updateNPCs(dt);
        this.updateDayNightAndWater(dt, elapsed);
        this.checkLocationMissionsAndPrompts(dt);

        // Update playerPos & telemetry smoothly
        this.hudState.speedKmh = this.activeVehicle
          ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6)
          : 0;
        if (this.activeVehicle) {
          this.hudState.fuel = Math.round(this.activeVehicle.fuel);
          this.hudState.vehicleHealth = Math.round(this.activeVehicle.health);
        }
        this.hudState.playerPos = {
          x: Number(this.playerPos.x.toFixed(1)),
          z: Number(this.playerPos.z.toFixed(1)),
          rot: this.playerYaw,
        };

        this.hudSyncTimer += dt;
        if (this.hudSyncTimer >= 0.04) {
          this.hudSyncTimer = 0;
          this.emitHUD();
        }
      } else {
        // Gentle orbital preview camera when on Start Screen
        if (!this.hudState.started) {
          this.camYaw += dt * 0.18;
          this.updateCamera(dt);
          this.updateTrafficLights(dt);
          this.updateRailway(dt);
          this.updateNPCs(dt);
          this.updateDayNightAndWater(dt, elapsed);
        }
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
