import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  ActiveServiceTask,
  BackGraphicId,
  BusStopDestination,
  CameraMode,
  CharacterAppearance,
  CITY_BUILD_CATALOG,
  CityBuildObject,
  CourierJob,
  ElevatorDef,
  FaceEmojiId,
  FISH_CATALOG,
  FISH_SIZE_TIERS,
  FishItem,
  GameHUDState,
  getFishSizePrice,
  HairStyleId,
  InteractZone,
  JobCategory,
  JobScope,
  LastRentSummary,
  LocalPresenceSnapshot,
  Mission,
  NearbyInteractionOption,
  OwnedProperty,
  PantsStyleId,
  PersonalCityMeta,
  PROPERTY_CATALOG,
  PropertyKind,
  RemotePlayerState,
  SaveData,
  ShirtPatternId,
  ShoeStyleId,
  SHOP_CATALOG,
  TimedRushMission,
  TRANSIT_FARES,
  TutorialStepItem,
  VehicleType,
  VEHICLE_SPECS,
  WorldMode,
} from './types';
import {
  AmusementParkAnimRefs,
  BirdInstance,
  CharacterRig,
  createBirdMesh,
  createBlockyCharacter,
  createPetAnimalMesh,
  createVehicleMesh,
  disposeCharacterRig,
  evaluateHalfPipeProfileLocal,
  getVehicleMaxPassengers,
  PetAnimalInstance,
  poseVehicleCharacterRig,
  setWorldNightLighting,
  setWorldSignLanguage,
  updateNightLandmarkLights,
  updateStreetLampGlowEffects,
  VEHICLE_SEAT_CONFIG,
  VehicleInstance,
} from './AssetBuilder';
import {
  buildWorldPlayerRig,
  CHARACTER_WORLD_SCALE,
  cloneStudioCharacterConfig,
  DEFAULT_CHARACTER_CONFIG,
  disposeWorldPlayerRig,
  hydrateAllCustomHairsFromDb,
  hydrateAllCustomHeadsFromDb,
  saveActiveCharacter,
  subscribeCustomHairs,
  subscribeCustomHeads,
  WorldPlayerRig,
} from '../character/caract2WorldAdapter';
import {
  decodeCompactAvatarCode,
  encodeCompactAvatarCode,
  hexNumberToCss,
  sanitizeCompactCharacterConfig,
} from '../character/compactAvatarCodec';
import {
  dispatchVaultAction,
  isVaultBackendConfigured,
  type SecureVaultSnapshot,
  type VaultActionPayload,
} from '../services/backendApi';
import type { AnimationId, CharacterConfig, EmotionId } from '../types/character';
import { applyFishingRodBend, FishingVisualRig, getFishVisualLength } from './FishingVisuals';
import { buildOpenWorld, TrafficLightGroup, WorldContext } from './WorldBuilder';
import {
  ADVENTURE_TUNNEL_SPAWN_EXIT,
  ADVENTURE_TUNNEL_TRIGGER,
  PERSONAL_CITY_BLOCKS,
  PERSONAL_CITY_SPAWN,
  PERSONAL_CITY_TUNNEL_TRIGGER,
  PersonalCityContext,
  buildPersonalCityValley,
  getPersonalCityRoadFacingYaw,
} from './PersonalCityBuilder';
import {
  CABLE_CAR_STATIONS,
  CAMPING_AREA_BOUNDS,
  CHUNK_SIZE,
  ChunkParkedVehicleSlot,
  CORE_AGRI_SHOP_DEF,
  CORE_BUS_DESTINATIONS,
  CORE_WAREHOUSE_DEF,
  EXPRESS_RAIL_LOOP_LENGTH,
  EXPRESS_RAIL_STATIONS,
  RAIL_LOOP_LENGTH,
  RoadSeg,
  SAKURA_PARK_BOUNDS,
  TRAIN_STATIONS,
  WATER_SURFACE_Y,
  getActiveRoadSegmentsNear,
  getAgriShopsInBounds,
  getCityInfoAt,
  getMacroCellCoords,
  getMonorailLoopLength,
  getPlantationsInBounds,
  getProceduralRoadAndLakeMask,
  getRailBridgeY,
  getSnowCoverage,
  getWarehousesInBounds,
  getWaterSurfaceAndDepth,
  isBlockedByAnyBusStop,
  isMetropolitanMacroCell,
  isNearUndergroundStationEntrance,
  isSnowRegionAt,
  isUrbanOrResidentialArea,
  resolveBusDestinationForCell,
  sampleCableCarAtDist,
  sampleExpressRailAtDist,
  sampleNearbyRoadPoint,
  sampleRailAtDist,
  setWaterGraphicsQuality,
  updateWaterWaves,
} from './ChunkManager';
import {
  hydrateMissions,
  loadGameData,
  loadUserLastPositionLocal,
  resetGameData,
  saveGameData,
  saveUserLastPositionLocal,
  unlockVehicleInSave,
} from './SaveManager';
import { soundSystem } from './SoundSystem';
import { classifyVehicleCockpit, FirstPersonCockpitSystem } from './FirstPersonCockpitBuilder';

// Pre-allocated vectors & colors for Zero-GC inside the animation loop
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _camOffset = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _worldRidePos = new THREE.Vector3();
const _ferrisCabinPos = new THREE.Vector3();
const _slidePos = new THREE.Vector3();
const _slideTan = new THREE.Vector3();
const _slideRight = new THREE.Vector3();
const _slideUp = new THREE.Vector3();
const _slideWorldUp = new THREE.Vector3(0, 1, 0);
const _sitBox = new THREE.Box3();
const _partBox = new THREE.Box3();
const _partMat = new THREE.Matrix4();
const _invParentMat = new THREE.Matrix4();
const _lotRaycaster = new THREE.Raycaster();
const _lotNdc = new THREE.Vector2();
const _lotGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _lotHit = new THREE.Vector3();
const GUEST_BLOCK_RADIUS = 22;
const SAVE_POS_BLOCK_DISTANCE = 66;
const _nightColor = new THREE.Color(0x0f1a36);
const _sunsetColor = new THREE.Color(0xf97316);
const _noonColor = new THREE.Color(0x7dd3fc);
const _skyColor = new THREE.Color(0x7dd3fc);
const _rainDaySkyColor = new THREE.Color(0x5b6c80);
const _rainNightSkyColor = new THREE.Color(0x0c152b);
const _snowDaySkyColor = new THREE.Color(0xcbd5e1);
const _snowNightSkyColor = new THREE.Color(0x142240);
const _overcastNightCol = new THREE.Color();
const _overcastDayCol = new THREE.Color();
const _overcastTarget = new THREE.Color();
const _daySunColor = new THREE.Color(0xfffbeb);
const _moonSunColor = new THREE.Color(0x88b0f0);
const _dayHemiSkyColor = new THREE.Color(0xdbeafe);
const _nightHemiSkyColor = new THREE.Color(0x2b4278);
const _dayHemiGroundColor = new THREE.Color(0x3f6212);
const _nightHemiGroundColor = new THREE.Color(0x16223a);
const _lightningSkyColor = new THREE.Color(0xdbeafe);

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
  popRank?: number;
  isDynamicOuter?: boolean;
  urbanOnly?: boolean;
  active?: boolean;
  relocateCooldown?: number;
  anchorX?: number;
  anchorZ?: number;
  dirX?: number;
  dirZ?: number;
  patrolOffset?: number;
  patrolSpan?: number;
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
  popRank?: number;
  isDynamicOuter?: boolean;
  roadYaw?: number;
  retargetTimer?: number;
  segAx?: number;
  segAz?: number;
  segBx?: number;
  segBz?: number;
  forwardAlongSeg?: boolean;
  segIsTunnel?: boolean;
  loopWaypoints?: [number, number][];
  loopIdx?: number;
  avoidOffset?: number;
  avoidDir?: number;
  stuckTimer?: number;
  lastSpeed?: number;
  isMetroRush?: boolean;
  dropState?: 'none' | 'pulling_over' | 'stopped' | 'merging';
  dropTimer?: number;
  dropCooldown?: number;
  dropOffset?: number;
}

interface DropoffPassenger {
  rig: CharacterRig;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  sidewalkDirX: number;
  sidewalkDirZ: number;
  phase: 'to_sidewalk' | 'to_door' | 'to_lift' | 'entering';
  targetDoorX?: number;
  targetDoorZ?: number;
  targetLiftX?: number;
  targetLiftZ?: number;
  enterTimer: number;
  stuckTimer: number;
  age: number;
  maxAge: number;
  walkPhase: number;
  speed: number;
}

interface RemotePlayerActor {
  uid: string;
  root: THREE.Group;
  rig: WorldPlayerRig;
  avatarSig: string;
  vehicleMesh: VehicleInstance | null;
  vehicleType: VehicleType | null;
  labelSprite: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelCtx: CanvasRenderingContext2D | null;
  labelTex: THREE.CanvasTexture;
  lastLabelKey: string;
  targetPos: THREE.Vector3;
  rawTargetPos: THREE.Vector3;
  predictedPos: THREE.Vector3;
  estVel: THREE.Vector3;
  lastPacketLocalMs: number;
  lastPacketSig: string;
  packetIntervalMs: number;
  targetYaw: number;
  currentPos: THREE.Vector3;
  currentYaw: number;
  walkPhase: number;
  isMoving: boolean;
  worldMode: WorldMode;
  cityId: string;
  shirtColor: number;
  pantsColor: number;
  skinColor: number;
  displayName: string;
  level: number;
  chatText: string;
  chatAtMs: number;
  passengerOfUid: string | null;
  passengerSeatIndex: number;
  speedKmh: number;
}

const COURIER_IN_CITY_NODES: { label: string; x: number; z: number }[] = [
  { label: 'Minimarket 24 Jam', x: -82, z: -12 },
  { label: 'Mini Life Grand Mall', x: -10, z: 20 },
  { label: 'Skyline Hotel & Apartemen', x: 10, z: -20 },
  { label: 'Bengkel Kota', x: -22, z: 49 },
  { label: 'Stasiun Kota Utama', x: 18, z: -77 },
  { label: 'Dermaga Danau Biru', x: 68, z: 22 },
  { label: 'Perumahan Barat', x: -54, z: 57 },
  { label: 'Taman Bunga Sakura', x: 217, z: 196 },
];

const COURIER_INTER_CITY_NODES: { label: string; x: number; z: number }[] = [
  { label: 'Kota Utara [KU1]', x: 0, z: -320 },
  { label: 'Kota Timur [KT1]', x: 320, z: 0 },
  { label: 'Kota Selatan [KS1]', x: 0, z: 320 },
  { label: 'Kota Barat [KB1]', x: -320, z: 0 },
  { label: 'Distrik Tenggara [DS1]', x: 320, z: 320 },
  { label: 'Kota Salju Utara [KU2]', x: 0, z: -640 },
];

const COURIER_NODES = [...COURIER_IN_CITY_NODES, ...COURIER_INTER_CITY_NODES];

const SERVICE_HOUSE_NODES: { label: string; scope: JobScope; x: number; z: number }[] = [
  { label: 'Rumah Warga #1 (Barat)', scope: 'in_city', x: -62, z: 20 },
  { label: 'Rumah Warga #2 (Barat)', scope: 'in_city', x: -62, z: 56.5 },
  { label: 'Rumah Warga #3 (Barat)', scope: 'in_city', x: -62, z: 72.5 },
  { label: 'Rumah Warga #4 (Utara)', scope: 'in_city', x: -20, z: -57 },
  { label: 'Rumah Warga #5 (Utara)', scope: 'in_city', x: 20, z: -57 },
  { label: 'Perumahan Kota Utara [KU1]', scope: 'inter_city', x: -36, z: -305 },
  { label: 'Perumahan Kota Timur [KT1]', scope: 'inter_city', x: 305, z: 36 },
  { label: 'Perumahan Kota Selatan [KS1]', scope: 'inter_city', x: 36, z: 305 },
  { label: 'Perumahan Kota Barat [KB1]', scope: 'inter_city', x: -305, z: -36 },
];

const RETAIL_SHOP_LOCATIONS: { shopId: string; label: string; x: number; z: number }[] = [
  { shopId: 'ice_cream', label: 'Kedai Es Krim Gelato', x: 17, z: 86 },
  { shopId: 'cafe_bakery', label: 'Kafe Kopi Senja & Bakery', x: -17, z: 86 },
  { shopId: 'bakso_noodle', label: 'Warung Bakso & Mie Juara', x: 56, z: -20 },
  { shopId: 'souvenir_snack', label: 'Toko Suvenir & Jajanan', x: 56, z: 18 },
  { shopId: 'agri_supply', label: CORE_AGRI_SHOP_DEF.title, x: CORE_AGRI_SHOP_DEF.dropX, z: CORE_AGRI_SHOP_DEF.dropZ },
];

const RUSH_DESTINATIONS: { label: string; scope: JobScope; x: number; z: number; sec: number; reward: number }[] = [
  { label: 'Dermaga Danau Biru', scope: 'in_city', x: 68, z: 22, sec: 65, reward: 160 },
  { label: 'Taman Bunga Sakura', scope: 'in_city', x: 217, z: 196, sec: 85, reward: 210 },
  { label: 'Monumen Emas Barat Laut', scope: 'in_city', x: -95, z: -95, sec: 75, reward: 190 },
  { label: 'Stasiun Kota Utama', scope: 'in_city', x: 18, z: -77, sec: 60, reward: 145 },
  { label: 'Kota Timur [KT1]', scope: 'inter_city', x: 320, z: 0, sec: 110, reward: 290 },
  { label: 'Kota Utara [KU1]', scope: 'inter_city', x: 0, z: -320, sec: 110, reward: 290 },
  { label: 'Kota Selatan [KS1]', scope: 'inter_city', x: 0, z: 320, sec: 110, reward: 290 },
  { label: 'Kota Salju Utara [KU2]', scope: 'inter_city', x: 0, z: -640, sec: 155, reward: 410 },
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
  private playerHeadlightSpot!: THREE.SpotLight;
  private playerHeadlightTarget!: THREE.Object3D;
  private interiorWarmLight!: THREE.PointLight;
  private amusementNightLight!: THREE.PointLight;
  private lastNightFactor = 0;
  private cachedNearbyActions: Array<NearbyInteractionOption & { execute: () => void }> = [];
  private adventureRoot = new THREE.Group();
  private personalCityRoot = new THREE.Group();
  private world!: WorldContext;
  private personalCity!: PersonalCityContext;
  private worldMode: WorldMode = 'adventure_city';
  private activePersonalCity: PersonalCityMeta | null = null;
  private selectedPersonalCityLotId: string | null = 'lot_w1';
  private personalCityBuilderOpen = false;
  private portalTriggerCooldown = 0;
  private safePosSyncTimer = 0;
  private presenceTickTimer = 0;
  private isAuthenticated = false;
  private authUidForPos = '';
  private authStateResolved = false;
  private guestOriginPos = new THREE.Vector3(0, 0, 14);
  private lastSavedPosTrack = new THREE.Vector3(0, 0, 14);
  private playerIdleStopTimer = 0;
  private onCloudSaveRequested: ((data: SaveData, immediate?: boolean) => void) | null = null;
  private onPresenceTick: ((snap: LocalPresenceSnapshot) => void) | null = null;
  private remotePlayers = new Map<string, RemotePlayerActor>();
  private remoteAnimElapsed = 0;
  private localPlayerUid = '';
  private localPlayerName = '';
  private localChatText = '';
  private localChatAtMs = 0;
  private localLabelSprite: THREE.Sprite | null = null;
  private localLabelCanvas: HTMLCanvasElement | null = null;
  private localLabelCtx: CanvasRenderingContext2D | null = null;
  private localLabelTex: THREE.CanvasTexture | null = null;
  private lastLocalLabelKey = '';
  private ridingDriverUid: string | null = null;
  private ridingDriverName = '';
  private ridingSeatIndex = 0;

  // Player, Vehicles & Train Riding
  private playerRig!: WorldPlayerRig;
  private unsubCustomHeads: (() => void) | null = null;
  private unsubCustomHairs: (() => void) | null = null;
  private playerPos = new THREE.Vector3(0, 0, 14);
  private playerVelY = 0;
  private playerYaw = 0;
  private isGrounded = true;
  private wasInWater = false;
  private vehicleWasInWater = false;
  private elapsedTime = 0;
  private walkAnimTime = 0;
  private playerIsMovingNow = false;
  private playerMoveSpeedMs = 0;
  private prevPresenceMoving = false;
  private distanceWalked = 0;
  private playerBlockedTimer = 0;
  private vehicleBlockedTimer = 0;
  private phaseToastCooldown = 0;

  private vehicles: VehicleInstance[] = [];
  private dynamicParkedVehicles: VehicleInstance[] = [];
  private chunkParkedVehicles = new Map<string, VehicleInstance>();
  private parkedAmbientMeta = new WeakMap<VehicleInstance, { popRank: number; isOuter: boolean }>();
  private activeVehicle: VehicleInstance | null = null;
  private inTrain = false;
  private trainSpeedBoost = false;
  private inExpressTrain = false;
  private expressTrainSpeedBoost = false;
  private inCableCar = false;
  private cableCarSpeedBoost = false;
  private inFerrisWheel = false;
  private activeParkRide: 'ferris_wheel' | 'carousel' | 'swing' | 'pirate_ship' | 'giant_slide' | 'halfpipe' | null = null;
  private activeFerrisPark: AmusementParkAnimRefs | null = null;
  private slideCurve: THREE.CatmullRomCurve3 | null = null;
  private slideProgress = 0;
  private slideSpeed = 0;
  private slideCooldown = 0;
  private slideSeatOffsetY = -0.92;
  private halfPipeS = 0;
  private halfPipeVel = 0;
  private halfPipeAirY = 0;
  private halfPipeAirVel = 0;
  private halfPipeSpin = 0;
  private halfPipeZOffset = 0;
  private halfPipeBoard: VehicleInstance | null = null;
  private skateOllieOffset = 0;
  private skateOllieVel = 0;
  private sittingBench: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    preSitX: number;
    preSitY: number;
    preSitZ: number;
  } | null = null;
  private sleepTimer = 0;
  private speedBoostTimer = 0;
  private staminaShieldTimer = 0;
  private turboBoostTimer = 0;
  private stamina = 100;
  private lastSavedStamina = 100;
  private lowStaminaWarned = false;
  private serviceJobActive = false;
  private pendingJobOffer: CourierJob | null = null;
  private activeServiceTask: ActiveServiceTask | null = null;
  private timedRushMission: TimedRushMission | null = null;
  private timedStoryNotifiedId: string | null = null;
  private propertyRentLastAtMs = 0;
  private lastRentSummary: LastRentSummary | null = null;

  // NPCs & Ambient Wildlife
  private pedestrians: NPCPedestrian[] = [];
  private npcCars: NPCCar[] = [];
  private dropoffPassengers: DropoffPassenger[] = [];
  private petAnimals: {
    mesh: PetAnimalInstance;
    kind: 'cat' | 'dog';
    anchorX: number;
    anchorZ: number;
    dirX: number;
    dirZ: number;
    offset: number;
    span: number;
    dir: number;
    speed: number;
    phase: number;
    x: number;
    z: number;
    popRank: number;
  }[] = [];
  private birds: {
    mesh: BirdInstance;
    centerX: number;
    centerZ: number;
    radiusX: number;
    radiusZ: number;
    altitude: number;
    angle: number;
    angularSpeed: number;
    flapSpeed: number;
    flapPhase: number;
    popRank: number;
  }[] = [];

  // Camera
  private camYaw = 0;
  private camPitch = 0.38;
  private cameraMode: CameraMode = 'third_person';
  private hideCharacter = false;
  private cockpitSystem!: FirstPersonCockpitSystem;
  private hiddenExteriorVehicle: VehicleInstance | null = null;
  private hiddenFerrisCabin: THREE.Object3D | null = null;

  // Dedicated Full-Body Character Studio
  private studioScene!: THREE.Scene;
  private studioCamera!: THREE.PerspectiveCamera;
  private studioControls!: OrbitControls;
  private studioRig: WorldPlayerRig | null = null;
  private studioKeyLight: THREE.DirectionalLight | null = null;
  private studioFloorMat: THREE.MeshStandardMaterial | null = null;
  private studioPlinthMat: THREE.MeshStandardMaterial | null = null;
  private studioBgMode: 'slate' | 'sky' | 'cream' | 'midnight' = 'slate';
  private studioHudSyncTimer = 0;

  // Input State (shared between Keyboard & Mobile Touch)
  public input = {
    forward: 0,
    right: 0,
    jump: false,
    sprint: false,
    brake: false,
    ascend: false,
    descend: false,
  };
  private keys: Record<string, boolean> = {};

  // Simulation Timers & State
  private clock = new THREE.Clock();
  private trafficTimer = 0;
  private fishingTimer = 0;
  private fishingVisuals: FishingVisualRig | null = null;
  private fishingCastOrigin = new THREE.Vector3();
  private fishingBobberPos = new THREE.Vector3();
  private fishingBobberTarget = new THREE.Vector3();
  private fishingWaterY = 0.08;
  private fishingPullHeld = false;
  private fishingProgress = 0;
  private fishingTension = 0;
  private fishingFishMoveTimer = 0;
  private fishingFishSurgeTimer = 0;
  private fishingReelSoundTimer = 0;
  private fishingHudEmitTimer = 0;
  private fishingPullDir: 'left' | 'right' | 'away' | 'center' = 'center';
  private pendingCaughtFish: FishItem | null = null;
  private fishingCatchAnimTimer = 0;
  private fishingCatchLaunchStart = new THREE.Vector3();
  private fishingCatchPendulumX = 0;
  private fishingCatchPendulumZ = 0;
  private fishingCatchPendulumVelX = 0;
  private fishingCatchPendulumVelZ = 0;
  private fishingRodBendForward = 0;
  private fishingRodBendSide = 0;
  private readonly _rodTipWorld = new THREE.Vector3();
  private readonly _fishHookWorld = new THREE.Vector3();
  private readonly _fishBaseAnchor = new THREE.Vector3();
  private notificationTimer = 0;
  private hudSyncTimer = 0;
  private promptCheckTimer = 0;
  private outerRelocateTimer = 0;
  private chunkVehicleSyncTimer = 0;
  private npcSpeedByVeh = new Map<VehicleInstance, number>();
  private cachedRoadSegsChunkKey = '';
  private cachedRoadSegs: RoadSeg[] = [];
  private menuRenderAccum = 0.05;
  private lastIsNight: boolean | null = null;
  private shadowFrameCounter = 0;
  private shadowUpdateInterval = 2;
  private currentPixelRatio = 1;
  private avgFrameMs = 16.7;
  private perfAdjustTimer = 0;
  private isMobileDevice = false;
  private waterWaveThrottle = 0;
  private prevBulbNightFactor = -1;

  // Dynamic Weather System (Random Day/Night Rain & Snowfall in Snow Regions)
  private weatherMode: 'clear' | 'rain' = 'clear';
  private weatherTimer = 18 + Math.random() * 24;
  private weatherIntensity = 0;
  private wasInSnowRegion = false;
  private snowRegionToastCooldown = 0;
  private baseFogDensity = 0.0044;
  private rainLines!: THREE.LineSegments;
  private rainPositions!: Float32Array;
  private rainSpeeds!: Float32Array;
  private rainCount = 0;
  private rainMat!: THREE.LineBasicMaterial;
  private lightningCooldown = 6 + Math.random() * 10;
  private lightningAge = 99;
  private lightningFlashIntensity = 0;
  private pendingThunderTimer = -1;
  private pendingThunderDist = 0.5;
  private lightningBoltLine!: THREE.LineSegments;
  private lightningBoltPositions!: Float32Array;
  private lightningBoltMat!: THREE.LineBasicMaterial;
  private snowPoints!: THREE.Points;
  private snowCoords!: Float32Array;
  private snowPositions!: Float32Array;
  private snowSpeeds!: Float32Array;
  private snowPhases!: Float32Array;
  private snowCount = 0;
  private snowMat!: THREE.PointsMaterial;
  private snowSpriteTex: THREE.CanvasTexture | null = null;
  private sakuraPoints!: THREE.Points;
  private sakuraCoords!: Float32Array;
  private activeSakuraZoneId = 'core_sakura';
  private sakuraPositions!: Float32Array;
  private sakuraSpeeds!: Float32Array;
  private sakuraPhases!: Float32Array;
  private sakuraCount = 0;
  private sakuraMat!: THREE.PointsMaterial;
  private sakuraSpriteTex: THREE.CanvasTexture | null = null;

  private saveData: SaveData;
  private missions: Mission[];
  private activeCourierJob: CourierJob | null = null;
  private courierSeed = 0;
  private hudState: GameHUDState;

  constructor(container: HTMLElement, onStateUpdate: (state: GameHUDState) => void) {
    this.container = container;
    this.onStateUpdate = onStateUpdate;
    this.saveData = loadGameData();
    this.stamina = typeof this.saveData.stamina === 'number' ? this.saveData.stamina : 100;
    this.lastSavedStamina = this.stamina;
    this.lowStaminaWarned = this.stamina < 25;
    this.staminaShieldTimer = this.saveData.staminaShieldTimer ?? 0;
    this.turboBoostTimer = this.saveData.turboBoostTimer ?? 0;
    this.missions = hydrateMissions(this.saveData);
    soundSystem.setEnabled(this.saveData.settings.soundEnabled);
    soundSystem.setVehicleVolume(this.saveData.settings.vehicleVolume ?? 0.5);
    setWorldSignLanguage(this.saveData.settings.language || 'id');

    const savedPos = this.saveData.lastSafePos;
    if (
      savedPos &&
      Number.isFinite(savedPos.x) &&
      Number.isFinite(savedPos.z) &&
      Math.abs(savedPos.x) < 12000 &&
      Math.abs(savedPos.z) < 12000 &&
      !getWaterSurfaceAndDepth(savedPos.x, savedPos.z).inWater
    ) {
      this.playerPos.set(savedPos.x, Math.max(0, Number.isFinite(savedPos.y) ? savedPos.y : 0), savedPos.z);
      this.playerYaw = Number.isFinite(savedPos.yaw) ? savedPos.yaw : 0;
      this.camYaw = this.playerYaw;
    }
    this.guestOriginPos.copy(this.playerPos);
    this.lastSavedPosTrack.copy(this.playerPos);

    const initActiveMission = this.saveData.missionsActive ? this.getFirstIncompleteMission() : null;
    this.hudState = {
      started: false,
      paused: false,
      money: this.saveData.money,
      stamina: Math.round(this.stamina),
      speedKmh: 0,
      fuel: 100,
      vehicleHealth: 100,
      inVehicle: false,
      inBoat: false,
      inHelicopter: false,
      altitude: 0,
      inTrain: false,
      trainStationName: '',
      trainSpeedBoost: false,
      inExpressTrain: false,
      expressTrainStationName: '',
      expressTrainSpeedBoost: false,
      inCableCar: false,
      cableCarStationName: '',
      cableCarSpeedBoost: false,
      inFerrisWheel: false,
      activeParkRide: null,
      inBus: false,
      currentCityCode: 'K0',
      currentCityName: 'Kota Utama',
      busDestinations: CORE_BUS_DESTINATIONS,
      sleepingOverlay: false,
      activeRetailShopId: null,
      activeElevator: null,
      activeElevatorFloorIdx: 0,
      speedBoostTimer: 0,
      staminaShieldTimer: Math.ceil(this.staminaShieldTimer),
      turboBoostTimer: Math.ceil(this.turboBoostTimer),
      energyPacks: this.saveData.energyPacks
        ? { ...this.saveData.energyPacks }
        : { shieldCount: 0, turboCount: 0, mealCount: 0 },
      staminaBonusClaimed: Boolean(this.saveData.staminaBonusClaimed),
      jobStreak: this.saveData.jobStreak ?? 0,
      purchasedShopTags: Array.isArray(this.saveData.purchasedShopTags) ? [...this.saveData.purchasedShopTags] : [],
      activeVehicleName: '',
      isPillion: false,
      ridingDriverName: null,
      passengerCount: 0,
      maxPassengers: 0,
      cameraMode: 'third_person',
      hideCharacter: false,
      timeOfDay: 10.5,
      weather: 'clear',
      inSnowRegion: false,
      nearbyPrompt: null,
      nearbyActionType: null,
      nearbyInteractions: [],
      interactionMenuOpen: false,
      canEnterVehicle: false,
      canFish: false,
      fishingState: 'idle',
      fishingProgress: 0,
      fishingTension: 0,
      fishingPulling: false,
      fishingFishSurging: false,
      fishingPullDir: 'center',
      lastCaughtFish: null,
      inventory: this.saveData.inventory,
      missions: this.missions,
      activeMission: initActiveMission,
      activeMissionTimeLeft:
        initActiveMission?.timeLimitSec !== undefined
          ? Math.ceil(initActiveMission.timeLeftSec ?? initActiveMission.timeLimitSec)
          : null,
      timedRushMission: null,
      missionsActive: this.saveData.missionsActive,
      courierJobActive: this.saveData.courierJobActive,
      serviceJobActive: false,
      activeCourierJob: null,
      pendingJobOffer: null,
      activeServiceTask: null,
      ownedProperties: Array.isArray(this.saveData.ownedProperties) ? [...this.saveData.ownedProperties] : [],
      propertyRentCooldownSec: 0,
      lastRentSummary: null,
      notification: null,
      hasDeliveryPackage: this.saveData.hasDeliveryPackage,
      playerPos: {
        x: Number(this.playerPos.x.toFixed(1)),
        z: Number(this.playerPos.z.toFixed(1)),
        rot: this.playerYaw,
      },
      trainPos: { x: 0, z: -70 },
      expressTrainPos: { x: -62, z: -88 },
      cableCarPos: { x: -16, z: -12 },
      trainWarning: false,
      ownedVehicles: this.saveData.ownedVehicles,
      character: { ...this.saveData.character },
      characterConfig: cloneStudioCharacterConfig(this.saveData.characterConfig),
      characterActiveAnim: 'idle',
      characterIdlePose: 'none',
      characterTriangles: 0,
      characterMaterials: 0,
      activeModal: 'none',
      dockCollapsed: false,
      language: this.saveData.settings.language || 'id',
      webglError: null,
      worldMode: 'adventure_city',
      activePersonalCity: null,
      personalCityObjects: Array.isArray(this.saveData.personalCityObjects) ? [...this.saveData.personalCityObjects] : [],
      selectedPersonalCityLotId: 'lot_w1',
      vaultProtected: false,
      bankBalance: this.saveData.bankBalance ?? 0,
      level: this.saveData.level ?? 1,
      xp: this.saveData.xp ?? 0,
      xpToNextLevel: this.getXpToNextLevel(this.saveData.level ?? 1),
      tutorialCompleted: Boolean(this.saveData.tutorialCompleted),
      tutorialSteps: this.buildTutorialStepItems(),
      onlinePlayerCount: 0,
      loginPromptOpen: false,
      guestDistanceMeters: 0,
    };

    this.initThree();
    if (this.saveData.courierJobActive) {
      this.assignNextCourierJob(false, { autoAccept: true });
    }
  }

  private vaultProtected = false;
  private onVaultCityMetaSynced: ((meta: Partial<PersonalCityMeta>) => void) | null = null;

  public setVaultCityMetaCallback(cb: ((meta: Partial<PersonalCityMeta>) => void) | null) {
    this.onVaultCityMetaSynced = cb;
  }

  public setVaultProtected(active: boolean) {
    this.vaultProtected = active;
    this.hudState.vaultProtected = active;
    this.emitHUD();
  }

  private applyAuthoritativeVault(vault: SecureVaultSnapshot) {
    this.saveData.money = vault.cash;
    this.saveData.bankBalance = vault.bankBalance;
    this.saveData.level = vault.level;
    this.saveData.xp = vault.xp;
    this.saveData.ownedVehicles = Array.from(
      new Set([...vault.ownedVehicles, 'bicycle', 'boat'])
    ) as VehicleType[];
    this.saveData.completedMissions = [...vault.completedMissions];
    if (Array.isArray(vault.tutorialStepsClaimed) && vault.tutorialStepsClaimed.length > 0) {
      this.saveData.tutorialStepsDone = [...vault.tutorialStepsClaimed];
    }
    if (vault.tutorialBonusClaimed) {
      this.saveData.tutorialCompleted = true;
    }
    if (Array.isArray(vault.ownedProperties)) {
      this.saveData.ownedProperties = [...vault.ownedProperties];
    }
    if (typeof vault.staminaBonusClaimed === 'boolean') {
      this.saveData.staminaBonusClaimed = vault.staminaBonusClaimed;
    }
    this.missions = hydrateMissions(this.saveData);
    if (vault.personalCity && Array.isArray(vault.personalCity.objects)) {
      this.saveData.personalCityObjects = [...vault.personalCity.objects];
      if (
        this.worldMode === 'personal_city' &&
        this.activePersonalCity &&
        this.activePersonalCity.cityId === vault.personalCity.cityId
      ) {
        this.activePersonalCity = {
          ...this.activePersonalCity,
          buildingCount: vault.personalCity.buildingCount,
          roadCount: vault.personalCity.roadCount,
          npcCount: vault.personalCity.npcCount,
          cityLevel: vault.personalCity.cityLevel,
        };
        this.hudState.activePersonalCity = { ...this.activePersonalCity };
        this.personalCity?.syncPlacedObjects(this.saveData.personalCityObjects);
        this.personalCity?.setSelectedLot(this.selectedPersonalCityLotId, this.saveData.personalCityObjects);
      }
      this.hudState.personalCityObjects = [...this.saveData.personalCityObjects];
      this.onVaultCityMetaSynced?.({
        buildingCount: vault.personalCity.buildingCount,
        roadCount: vault.personalCity.roadCount,
        npcCount: vault.personalCity.npcCount,
        cityLevel: vault.personalCity.cityLevel,
      });
    }

    this.hudState.money = this.saveData.money;
    this.hudState.bankBalance = this.saveData.bankBalance;
    this.hudState.level = this.saveData.level;
    this.hudState.xp = this.saveData.xp;
    this.hudState.xpToNextLevel = this.getXpToNextLevel(this.saveData.level);
    this.hudState.ownedVehicles = [...this.saveData.ownedVehicles];
    this.hudState.ownedProperties = Array.isArray(this.saveData.ownedProperties)
      ? [...this.saveData.ownedProperties]
      : [];
    this.hudState.staminaBonusClaimed = Boolean(this.saveData.staminaBonusClaimed);
    this.hudState.missions = this.missions;
    this.hudState.activeMission = this.saveData.missionsActive ? this.getFirstIncompleteMission() : null;
    this.hudState.tutorialCompleted = Boolean(this.saveData.tutorialCompleted);
    this.hudState.tutorialSteps = this.buildTutorialStepItems();
    saveGameData(this.saveData);
    this.emitHUD();
  }

  private syncVaultInBackground(payload: VaultActionPayload) {
    if (!this.vaultProtected || !isVaultBackendConfigured()) return;
    void dispatchVaultAction(payload).then((res) => {
      if (res?.ok && res.vault) {
        this.applyAuthoritativeVault(res.vault);
      } else if (res && !res.ok && res.error) {
        this.showNotification(res.error);
      }
    });
  }

  private getXpToNextLevel(level: number): number {
    return 100 + Math.max(0, level - 1) * 50;
  }

  private buildTutorialStepItems(): TutorialStepItem[] {
    const doneSet = new Set(this.saveData.tutorialStepsDone || []);
    const defs: Array<Omit<TutorialStepItem, 'done'>> = [
      {
        id: 'move',
        titleId: 'Berjalan / Berlari di Adventure City',
        titleEn: 'Walk or Sprint in Adventure City',
        descId: 'Gunakan WASD / Joystick & Shift untuk bergerak',
        descEn: 'Use WASD / Joystick & Shift to move around',
      },
      {
        id: 'drive',
        titleId: 'Kendarai Kendaraan',
        titleEn: 'Drive a Vehicle',
        descId: 'Dekati mobil/motor lalu tekan E untuk mengemudi',
        descEn: 'Approach any car/bike and press E to drive',
      },
      {
        id: 'work',
        titleId: 'Bekerja / Memancing / Misi',
        titleEn: 'Work, Fish, or Complete a Mission',
        descId: 'Tangkap ikan, jadi kurir, atau selesaikan misi kota',
        descEn: 'Catch fish, deliver packages, or finish a quest',
      },
      {
        id: 'earn',
        titleId: 'Kumpulkan Uang & XP',
        titleEn: 'Earn Cash & XP',
        descId: 'Jual ikan atau klaim hadiah misi untuk modal kota',
        descEn: 'Sell fish or claim rewards to grow your balance',
      },
      {
        id: 'valley_tunnel',
        titleId: 'Temukan Terowongan Lembah Gelap',
        titleEn: 'Find the Dark Valley Tunnel',
        descId: 'Berada di sisi Jalan Ring Barat (X: -115, Z: 72)',
        descEn: 'Located off the West Ring Road (X: -115, Z: 72)',
      },
      {
        id: 'personal_city',
        titleId: 'Masuk ke Kota Pribadi',
        titleEn: 'Enter Your Personal City Valley',
        descId: 'Masuk melalui terowongan gelap ke lahan 240×240m',
        descEn: 'Pass through the tunnel into your 240×240m valley',
      },
    ];
    return defs.map((d) => ({
      ...d,
      done: Boolean(this.saveData.tutorialCompleted) || doneSet.has(d.id),
    }));
  }

  private getActiveGroundHeight(x: number, z: number, refY?: number): number {
    if (this.worldMode === 'personal_city' && this.personalCity) {
      return this.personalCity.getGroundHeight(x, z, refY);
    }
    return this.world.getGroundHeight(x, z, refY);
  }

  private getActiveColliders() {
    if (this.worldMode === 'personal_city' && this.personalCity) {
      return this.personalCity.colliders;
    }
    return this.world.getAllActiveColliders();
  }

  private getActiveInteractZones(): InteractZone[] {
    if (this.worldMode === 'personal_city' && this.personalCity) {
      return this.personalCity.interactZones;
    }
    return this.world.getAllActiveInteractZones();
  }

  private getActiveInteriors() {
    if (this.worldMode === 'personal_city' && this.personalCity) {
      return this.personalCity.interiors;
    }
    return this.world.getAllActiveInteriors();
  }

  private getActiveElevators(): ElevatorDef[] {
    if (this.worldMode === 'personal_city' && this.personalCity) {
      return this.personalCity.elevators;
    }
    return this.world.getAllActiveElevators();
  }

  private isVehicleInActiveWorld(v: VehicleInstance): boolean {
    if (!v.group.visible) return false;
    if (v === this.activeVehicle) return true;
    const parent = v.group.parent;
    if (parent === this.adventureRoot) return this.worldMode === 'adventure_city';
    if (parent === this.personalCityRoot) return this.worldMode === 'personal_city';
    return true;
  }

  public setAuthState(authenticated: boolean, uid = '') {
    this.isAuthenticated = authenticated;
    this.authUidForPos = authenticated ? uid : '';
    this.authStateResolved = true;
    this.playerIdleStopTimer = 0;
    if (authenticated) {
      this.hudState.loginPromptOpen = false;
      this.hudState.guestDistanceMeters = 0;
      this.lastSavedPosTrack.copy(this.playerPos);
    } else {
      this.guestOriginPos.copy(this.playerPos);
      this.hudState.loginPromptOpen = false;
      this.hudState.guestDistanceMeters = 0;
    }
    this.emitHUD();
  }

  public dismissGuestLoginPrompt() {
    this.hudState.loginPromptOpen = false;
    const dx = this.playerPos.x - this.guestOriginPos.x;
    const dz = this.playerPos.z - this.guestOriginPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist >= GUEST_BLOCK_RADIUS - 2.5) {
      const safeRatio = dist > 0.01 ? (GUEST_BLOCK_RADIUS - 3.5) / dist : 0;
      const sx = this.guestOriginPos.x + dx * safeRatio;
      const sz = this.guestOriginPos.z + dz * safeRatio;
      const sy = this.getActiveGroundHeight(sx, sz, this.playerPos.y);
      this.playerPos.set(sx, sy, sz);
      if (this.activeVehicle) {
        this.activeVehicle.speed = 0;
        this.activeVehicle.group.position.set(sx, sy, sz);
      } else {
        this.playerRig.root.position.copy(this.playerPos);
      }
      this.hudState.guestDistanceMeters = Math.round(Math.hypot(sx - this.guestOriginPos.x, sz - this.guestOriginPos.z));
    }
    this.emitHUD();
  }

  public flushPositionToLocalStorage() {
    if (!this.isAuthenticated || !this.authUidForPos) return;
    this.saveLastPositionNow(false);
  }

  public resetGuestSpawnAfterLogout() {
    this.saveData.lastSafePos = { x: 0, y: 0, z: 14, yaw: 0 };
    this.saveData.lastSafePosAt = undefined;
    this.saveData.lastSafePosUid = undefined;
    saveGameData(this.saveData);
    this.guestOriginPos.copy(this.playerPos);
    this.hudState.guestDistanceMeters = 0;
    this.hudState.loginPromptOpen = false;
    this.emitHUD();
  }

  private saveLastPositionNow(triggerCloud = true) {
    if (
      !this.isAuthenticated ||
      !this.authUidForPos ||
      this.inTrain ||
      this.inExpressTrain ||
      this.inCableCar ||
      this.inFerrisWheel ||
      this.activeParkRide ||
      this.ridingDriverUid
    ) {
      return;
    }
    if (
      this.worldMode === 'adventure_city' &&
      getWaterSurfaceAndDepth(this.playerPos.x, this.playerPos.z).inWater
    ) {
      return;
    }
    const now = Date.now();
    const cleanPos = {
      x: Number(this.playerPos.x.toFixed(1)),
      y: Number(Math.max(0, this.playerPos.y).toFixed(2)),
      z: Number(this.playerPos.z.toFixed(1)),
      yaw: Number(this.playerYaw.toFixed(3)),
    };
    this.saveData.lastWorld = this.worldMode;
    if (this.worldMode === 'adventure_city') {
      this.saveData.lastSafePos = cleanPos;
      this.saveData.lastSafePosAt = now;
      this.saveData.lastSafePosUid = this.authUidForPos;
    }
    saveUserLastPositionLocal({
      uid: this.authUidForPos,
      x: cleanPos.x,
      y: cleanPos.y,
      z: cleanPos.z,
      yaw: cleanPos.yaw,
      world: this.worldMode,
      savedAt: now,
    });
    saveGameData(this.saveData);
    this.lastSavedPosTrack.copy(this.playerPos);
    if (triggerCloud) {
      this.onCloudSaveRequested?.(this.getCloudSaveSnapshot(), false);
    }
  }

  public setCloudSaveCallback(cb: ((data: SaveData, immediate?: boolean) => void) | null) {
    this.onCloudSaveRequested = cb;
  }

  public getCloudSaveSnapshot(): SaveData {
    this.saveData.stamina = Math.round(this.stamina);
    this.saveData.lastWorld = this.worldMode;
    if (
      this.isAuthenticated &&
      this.worldMode === 'adventure_city' &&
      !this.inTrain &&
      !this.inExpressTrain &&
      !this.inCableCar &&
      !this.inFerrisWheel &&
      !this.activeParkRide &&
      !this.ridingDriverUid &&
      !getWaterSurfaceAndDepth(this.playerPos.x, this.playerPos.z).inWater
    ) {
      this.saveData.lastSafePos = {
        x: Number(this.playerPos.x.toFixed(1)),
        y: Number(Math.max(0, this.playerPos.y).toFixed(2)),
        z: Number(this.playerPos.z.toFixed(1)),
        yaw: Number(this.playerYaw.toFixed(3)),
      };
    }
    return { ...this.saveData };
  }

  private persistProgress(immediate = false) {
    const snap = this.getCloudSaveSnapshot();
    saveGameData(snap);
    this.onCloudSaveRequested?.(snap, immediate);
  }

  public applyCloudProfile(cloudData: SaveData, isReturningPlayer: boolean) {
    this.saveData = {
      ...this.saveData,
      ...cloudData,
      character: { ...this.saveData.character, ...(cloudData.character || {}) },
      characterConfig: cloudData.characterConfig
        ? cloneStudioCharacterConfig(cloudData.characterConfig)
        : cloneStudioCharacterConfig(this.saveData.characterConfig),
      settings: { ...this.saveData.settings, ...(cloudData.settings || {}) },
    };

    this.stamina = typeof this.saveData.stamina === 'number' ? this.saveData.stamina : 100;
    this.lastSavedStamina = this.stamina;
    this.staminaShieldTimer = this.saveData.staminaShieldTimer ?? this.staminaShieldTimer;
    this.turboBoostTimer = this.saveData.turboBoostTimer ?? this.turboBoostTimer;
    this.missions = hydrateMissions(this.saveData);
    saveGameData(this.saveData);

    const savedUsername = this.saveData.settings?.username
      ?.replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 24);
    if (savedUsername) {
      this.localPlayerName = savedUsername;
      this.lastLocalLabelKey = '';
      this.ensureLocalLabelSprite();
      this.drawLocalLabel();
    }

    // Rebuild character mesh if appearance loaded from cloud differs
    if (this.sittingBench) {
      this.standUpFromBench();
    }
    if (this.playerRig) {
      this.playerRig.root.parent?.remove(this.playerRig.root);
      this.scene.remove(this.playerRig.bobber);
      disposeWorldPlayerRig(this.playerRig);
      this.playerRig = buildWorldPlayerRig(this.saveData.characterConfig, true);
      this.hudState.characterTriangles = this.playerRig.triangleCount;
      this.hudState.characterMaterials = this.playerRig.materialCount;
      this.scene.add(this.playerRig.bobber);

      const shouldHideRig =
        this.hideCharacter ||
        ((this.inTrain || this.inExpressTrain || this.inCableCar) && this.cameraMode === 'hood') ||
        (this.inFerrisWheel && this.cameraMode !== 'far_chase') ||
        (!this.ridingDriverUid &&
          this.activeVehicle !== null &&
          (!this.activeVehicle.hasOpenCabin ||
            (this.activeVehicle.type === 'helicopter' && this.cameraMode === 'hood')));

      if (this.inTrain || this.inExpressTrain || this.inCableCar) {
        this.syncActiveTransitPlayerRig();
      } else if (this.activeVehicle && this.activeVehicle.hasOpenCabin) {
        this.attachPlayerRigToVehicle(this.activeVehicle);
      } else {
        this.playerRig.root.position.copy(this.playerPos);
        this.playerRig.root.rotation.y = this.playerYaw;
        this.scene.add(this.playerRig.root);
      }
      this.playerRig.root.visible = !shouldHideRig;
    }

    // Restore returning player's safe position (preferring localStorage user record if fresher)
    const localRec = this.authUidForPos ? loadUserLastPositionLocal(this.authUidForPos) : null;
    const sp =
      localRec && localRec.world === 'adventure_city'
        ? { x: localRec.x, y: localRec.y, z: localRec.z, yaw: localRec.yaw }
        : isReturningPlayer
          ? this.saveData.lastSafePos
          : null;
    if (sp && this.worldMode === 'adventure_city') {
      if (
        Number.isFinite(sp.x) &&
        Number.isFinite(sp.z) &&
        Math.abs(sp.x) < 12000 &&
        Math.abs(sp.z) < 12000 &&
        !getWaterSurfaceAndDepth(sp.x, sp.z).inWater
      ) {
        this.world.chunkManager.update(sp.x, sp.z, true);
        const safeY = this.world.getGroundHeight(sp.x, sp.z);
        this.playerPos.set(sp.x, safeY, sp.z);
        this.syncChunkParkedVehicles(true);
        this.playerYaw = Number.isFinite(sp.yaw) ? sp.yaw : 0;
        this.camYaw = this.playerYaw;
        this.playerRig.root.position.copy(this.playerPos);
        this.playerRig.root.rotation.y = this.playerYaw;
        this.lastSavedPosTrack.copy(this.playerPos);
      }
    }

    this.hudState.money = this.saveData.money;
    this.hudState.bankBalance = this.saveData.bankBalance ?? 0;
    this.hudState.level = this.saveData.level ?? 1;
    this.hudState.xp = this.saveData.xp ?? 0;
    this.hudState.xpToNextLevel = this.getXpToNextLevel(this.hudState.level);
    this.hudState.stamina = Math.round(this.stamina);
    this.hudState.staminaShieldTimer = Math.ceil(this.staminaShieldTimer);
    this.hudState.turboBoostTimer = Math.ceil(this.turboBoostTimer);
    this.hudState.energyPacks = this.saveData.energyPacks
      ? { ...this.saveData.energyPacks }
      : { shieldCount: 0, turboCount: 0, mealCount: 0 };
    this.hudState.staminaBonusClaimed = Boolean(this.saveData.staminaBonusClaimed);
    this.hudState.jobStreak = this.saveData.jobStreak ?? 0;
    this.hudState.purchasedShopTags = Array.isArray(this.saveData.purchasedShopTags)
      ? [...this.saveData.purchasedShopTags]
      : [];
    this.hudState.ownedProperties = Array.isArray(this.saveData.ownedProperties)
      ? [...this.saveData.ownedProperties]
      : [];
    this.hudState.inventory = [...this.saveData.inventory];
    this.hudState.ownedVehicles = [...this.saveData.ownedVehicles];
    this.hudState.personalCityObjects = Array.isArray(this.saveData.personalCityObjects)
      ? [...this.saveData.personalCityObjects]
      : [];
    this.hudState.missions = this.missions;
    this.hudState.activeMission = this.saveData.missionsActive ? this.getFirstIncompleteMission() : null;
    this.hudState.character = { ...this.saveData.character };
    this.hudState.characterConfig = cloneStudioCharacterConfig(this.saveData.characterConfig);
    this.hudState.tutorialCompleted = Boolean(this.saveData.tutorialCompleted);
    this.hudState.tutorialSteps = this.buildTutorialStepItems();
    if (this.personalCity && Array.isArray(this.saveData.personalCityObjects)) {
      this.personalCity.syncPlacedObjects(this.saveData.personalCityObjects);
      this.personalCity.setSelectedLot(this.selectedPersonalCityLotId, this.saveData.personalCityObjects);
    }
    this.emitHUD();
  }

  public gainXp(amount: number) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const cleanXp = Math.round(amount);
    let level = this.saveData.level ?? 1;
    let xp = (this.saveData.xp ?? 0) + cleanXp;
    let leveledUp = false;
    while (xp >= this.getXpToNextLevel(level)) {
      xp -= this.getXpToNextLevel(level);
      level += 1;
      leveledUp = true;
      this.saveData.money += 75;
    }
    this.saveData.level = level;
    this.saveData.xp = xp;
    this.hudState.level = level;
    this.hudState.xp = xp;
    this.hudState.xpToNextLevel = this.getXpToNextLevel(level);
    this.hudState.money = this.saveData.money;
    if (leveledUp) {
      soundSystem.playMissionComplete();
      this.showNotification(`Naik ke Level ${level}! Bonus +75$T telah ditambahkan.`);
    }
    this.syncVaultInBackground({ action: 'add_xp', amount: cleanXp });
    this.persistProgress(false);
    this.emitHUD();
  }

  public depositToBank(amount: number): boolean {
    const clean = Math.floor(amount);
    const prevMoney = this.saveData.money;
    const prevBank = this.saveData.bankBalance ?? 0;
    if (!Number.isFinite(clean) || clean <= 0 || clean > prevMoney) {
      this.showNotification('Saldo tunai tidak cukup untuk setor ke Bank.');
      return false;
    }
    this.saveData.money = prevMoney - clean;
    this.saveData.bankBalance = prevBank + clean;
    this.hudState.money = this.saveData.money;
    this.hudState.bankBalance = this.saveData.bankBalance;
    soundSystem.playCashRegister();
    this.showNotification(`Setor ${clean}$T ke Rekening Bank berhasil!`);
    this.syncVaultInBackground({ action: 'bank_deposit', amount: clean });
    this.persistProgress(true);
    this.emitHUD();
    return true;
  }

  public withdrawFromBank(amount: number): boolean {
    const clean = Math.floor(amount);
    const prevMoney = this.saveData.money;
    const currentBank = this.saveData.bankBalance ?? 0;
    if (!Number.isFinite(clean) || clean <= 0 || clean > currentBank) {
      this.showNotification('Saldo Bank tidak cukup untuk ditarik.');
      return false;
    }
    this.saveData.bankBalance = currentBank - clean;
    this.saveData.money = prevMoney + clean;
    this.hudState.money = this.saveData.money;
    this.hudState.bankBalance = this.saveData.bankBalance;
    soundSystem.playCashRegister();
    this.showNotification(`Tarik tunai ${clean}$T dari Bank berhasil!`);
    this.syncVaultInBackground({ action: 'bank_withdraw', amount: clean });
    this.persistProgress(true);
    this.emitHUD();
    return true;
  }

  public completeTutorialStep(stepId: TutorialStepItem['id']) {
    if (this.saveData.tutorialCompleted) return;
    const list = this.saveData.tutorialStepsDone || [];
    if (list.includes(stepId)) return;
    list.push(stepId);
    this.saveData.tutorialStepsDone = list;
    this.saveData.money += 40;
    this.hudState.money = this.saveData.money;
    this.syncVaultInBackground({ action: 'claim_tutorial_step', stepId });
    this.gainXp(25);

    const allIds: TutorialStepItem['id'][] = ['move', 'drive', 'work', 'earn', 'valley_tunnel', 'personal_city'];
    if (allIds.every((id) => list.includes(id))) {
      this.saveData.tutorialCompleted = true;
      this.hudState.tutorialCompleted = true;
      this.saveData.money += 150;
      this.hudState.money = this.saveData.money;
      soundSystem.playMissionComplete();
      this.showNotification('Tutorial Awal Selesai! Hadiah +150$T · Kota Pribadi siap kamu kembangkan!');
    }
    this.hudState.tutorialSteps = this.buildTutorialStepItems();
    this.persistProgress(true);
    this.emitHUD();
  }

  public skipOrFinishTutorial() {
    if (this.saveData.tutorialCompleted) return;
    this.saveData.tutorialCompleted = true;
    this.saveData.tutorialStepsDone = ['move', 'drive', 'work', 'earn', 'valley_tunnel', 'personal_city'];
    this.hudState.tutorialCompleted = true;
    this.hudState.tutorialSteps = this.buildTutorialStepItems();
    this.showNotification('Tutorial ditutup. Kamu bebas menjelajahi Adventure City & Kota Pribadi!');
    this.persistProgress(true);
    this.emitHUD();
  }

  public openTunnelPortalModal() {
    if (this.activeVehicle) {
      this.activeVehicle.speed = 0;
    }
    this.completeTutorialStep('valley_tunnel');
    this.hudState.activeModal = 'tunnel_portal';
    this.emitHUD();
  }

  public backOutFromTunnel() {
    this.portalTriggerCooldown = 3.5;
    this.hudState.activeModal = 'none';
    if (this.worldMode === 'adventure_city') {
      const actor = this.activeVehicle ? this.activeVehicle.group.position : this.playerPos;
      const isInOrAtTunnel =
        actor.x >= ADVENTURE_TUNNEL_TRIGGER.minX - 6 &&
        actor.x <= -102 &&
        Math.abs(actor.z - ADVENTURE_TUNNEL_TRIGGER.centerZ) < 15 &&
        actor.y < 1.2;
      if (isInOrAtTunnel) {
        const targetX = ADVENTURE_TUNNEL_SPAWN_EXIT.x;
        const targetZ = ADVENTURE_TUNNEL_SPAWN_EXIT.z;
        const targetY = this.world.getGroundHeight(targetX, targetZ);
        if (this.activeVehicle) {
          this.activeVehicle.speed = 0;
          this.activeVehicle.group.position.set(targetX, targetY, targetZ);
          this.activeVehicle.group.rotation.y = ADVENTURE_TUNNEL_SPAWN_EXIT.yaw;
        }
        this.playerPos.set(targetX, targetY, targetZ);
        this.playerYaw = ADVENTURE_TUNNEL_SPAWN_EXIT.yaw;
        this.camYaw = this.playerYaw;
        this.playerRig.root.position.copy(this.playerPos);
        this.playerRig.root.rotation.y = this.playerYaw;
      }
    } else {
      const targetX = PERSONAL_CITY_SPAWN.x;
      const targetZ = PERSONAL_CITY_SPAWN.z;
      const targetY = this.personalCity.getGroundHeight(targetX, targetZ);
      if (this.activeVehicle) {
        this.activeVehicle.speed = 0;
        this.activeVehicle.group.position.set(targetX, targetY, targetZ);
        this.activeVehicle.group.rotation.y = PERSONAL_CITY_SPAWN.yaw;
      }
      this.playerPos.set(targetX, targetY, targetZ);
      this.playerYaw = PERSONAL_CITY_SPAWN.yaw;
      this.camYaw = this.playerYaw;
      this.playerRig.root.position.copy(this.playerPos);
      this.playerRig.root.rotation.y = this.playerYaw;
    }
    this.emitHUD();
  }

  public enterPersonalCity(cityMeta: PersonalCityMeta) {
    if (!this.isAuthenticated && this.authStateResolved) {
      this.hudState.loginPromptOpen = true;
      this.showNotification('Login dengan Google untuk memasuki Kota Pribadi!');
      this.emitHUD();
      return;
    }
    this.cancelFishing();
    if (this.sittingBench) this.standUpFromBench();
    if (this.inTrain) this.exitTrain();
    if (this.inExpressTrain) this.exitExpressTrain();
    if (this.inCableCar) this.exitCableCar();
    if (this.inFerrisWheel || this.activeParkRide) this.exitParkRide();
    if (this.ridingDriverUid) this.exitPassengerRide();

    // Water vessels cannot drive on dry valley road — exit neatly before transitioning
    if (this.activeVehicle && (this.activeVehicle.type === 'boat' || this.activeVehicle.type === 'jetski')) {
      this.exitVehicle();
    }

    this.worldMode = 'personal_city';
    this.activePersonalCity = cityMeta;
    this.adventureRoot.visible = false;
    this.personalCityRoot.visible = true;
    this.portalTriggerCooldown = 4.5;

    const sx = PERSONAL_CITY_SPAWN.x;
    const sz = PERSONAL_CITY_SPAWN.z;
    const sy = this.personalCity.getGroundHeight(sx, sz);

    if (this.activeVehicle) {
      if (this.activeVehicle.group.parent !== this.scene) {
        this.scene.add(this.activeVehicle.group);
      }
      this.activeVehicle.speed = 0;
      this.activeVehicle.group.visible = true;
      this.activeVehicle.group.position.set(sx, sy, sz);
      this.activeVehicle.group.rotation.y = PERSONAL_CITY_SPAWN.yaw;
    }

    this.playerPos.set(sx, sy, sz);
    this.playerYaw = PERSONAL_CITY_SPAWN.yaw;
    this.camYaw = PERSONAL_CITY_SPAWN.yaw;
    this.playerVelY = 0;
    this.isGrounded = true;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;

    this.hudState.worldMode = 'personal_city';
    this.hudState.activePersonalCity = cityMeta;
    this.hudState.currentCityCode = 'KP';
    this.hudState.currentCityName = cityMeta.name;
    this.hudState.activeModal = 'none';

    const ownObjects =
      cityMeta.cityId === (this.saveData.personalCityId || 'city_local_preview') &&
      Array.isArray(this.saveData.personalCityObjects)
        ? this.saveData.personalCityObjects
        : [];
    this.personalCity?.syncPlacedObjects(ownObjects);
    if (!this.selectedPersonalCityLotId || this.isPersonalCityLotOccupied(this.selectedPersonalCityLotId, ownObjects)) {
      this.selectedPersonalCityLotId = this.findNearestFreePersonalLotId(ownObjects, sx, sz);
    }
    this.personalCity?.setSelectedLot(this.selectedPersonalCityLotId, ownObjects);
    this.personalCity?.setBuilderOverlayVisible(this.personalCityBuilderOpen);
    this.hudState.selectedPersonalCityLotId = this.selectedPersonalCityLotId;
    this.hudState.personalCityObjects = [...ownObjects];

    soundSystem.playMissionComplete();
    this.completeTutorialStep('valley_tunnel');
    this.completeTutorialStep('personal_city');
    const landW = Math.round(cityMeta.bounds.maxX - cityMeta.bounds.minX);
    const landD = Math.round(cityMeta.bounds.maxZ - cityMeta.bounds.minZ);
    this.showNotification(`Selamat datang di ${cityMeta.name} (${landW}×${landD}m)!`);
    this.persistProgress(true);
    this.emitHUD();
  }

  public applyPersonalCityObjects(objects: CityBuildObject[]) {
    if (this.personalCity) {
      this.personalCity.syncPlacedObjects(objects);
      this.personalCity.setSelectedLot(this.selectedPersonalCityLotId, objects);
    }
    this.hudState.personalCityObjects = [...objects];
    this.emitHUD();
  }

  private isPersonalCityLotOccupied(lotId: string, objects: CityBuildObject[]): boolean {
    const lot = PERSONAL_CITY_BLOCKS.find((l) => l.id === lotId);
    if (!lot) return false;
    return objects.some(
      (o) =>
        o.category !== 'infrastructure' &&
        Math.abs(o.x - lot.x) <= lot.halfW - 0.5 &&
        Math.abs(o.z - lot.z) <= lot.halfD - 0.5
    );
  }

  private findNearestFreePersonalLotId(
    objects: CityBuildObject[],
    refX = this.playerPos.x,
    refZ = this.playerPos.z
  ): string | null {
    let bestId: string | null = null;
    let bestDist = Infinity;
    for (const lot of PERSONAL_CITY_BLOCKS) {
      if (this.isPersonalCityLotOccupied(lot.id, objects)) continue;
      const d = Math.hypot(lot.x - refX, lot.z - refZ);
      if (d < bestDist) {
        bestDist = d;
        bestId = lot.id;
      }
    }
    return bestId;
  }

  public selectPersonalCityBlock(lotId: string | null) {
    const objects = Array.isArray(this.saveData.personalCityObjects)
      ? this.saveData.personalCityObjects
      : [];
    const lot = lotId ? PERSONAL_CITY_BLOCKS.find((l) => l.id === lotId) : null;
    this.selectedPersonalCityLotId = lot ? lot.id : null;
    this.hudState.selectedPersonalCityLotId = this.selectedPersonalCityLotId;
    this.personalCity?.setSelectedLot(this.selectedPersonalCityLotId, objects);
    if (lot) {
      const occ = this.isPersonalCityLotOccupied(lot.id, objects);
      this.showNotification(
        occ
          ? `${lot.label} (${lot.district}) sudah terisi bangunan.`
          : `${lot.label} (${lot.district}) dipilih! Pintu depan bangunan otomatis menghadap jalan.`
      );
    }
    this.emitHUD();
  }

  public selectNearestFreePersonalLot(): string | null {
    const objects = Array.isArray(this.saveData.personalCityObjects)
      ? this.saveData.personalCityObjects
      : [];
    const px = this.activeVehicle ? this.activeVehicle.group.position.x : this.playerPos.x;
    const pz = this.activeVehicle ? this.activeVehicle.group.position.z : this.playerPos.z;
    const nextId = this.findNearestFreePersonalLotId(objects, px, pz);
    if (!nextId) {
      this.showNotification('Semua 24 blok lahan kota sudah terisi! Bongkar salah satu atau pilih menu Kelola.');
      return null;
    }
    this.selectPersonalCityBlock(nextId);
    return nextId;
  }

  public setPersonalCityBuilderOpen(open: boolean) {
    this.personalCityBuilderOpen = open;
    const objects = Array.isArray(this.saveData.personalCityObjects)
      ? this.saveData.personalCityObjects
      : [];
    if (open && (!this.selectedPersonalCityLotId || this.isPersonalCityLotOccupied(this.selectedPersonalCityLotId, objects))) {
      const px = this.activeVehicle ? this.activeVehicle.group.position.x : this.playerPos.x;
      const pz = this.activeVehicle ? this.activeVehicle.group.position.z : this.playerPos.z;
      this.selectedPersonalCityLotId = this.findNearestFreePersonalLotId(objects, px, pz);
    }
    this.hudState.selectedPersonalCityLotId = this.selectedPersonalCityLotId;
    this.personalCity?.setSelectedLot(this.selectedPersonalCityLotId, objects);
    this.personalCity?.setBuilderOverlayVisible(open);
    this.emitHUD();
  }

  public handlePersonalCityViewportTap(clientX: number, clientY: number): boolean {
    if (
      this.worldMode !== 'personal_city' ||
      !this.hudState.started ||
      this.hudState.paused ||
      this.hudState.activeModal !== 'none' ||
      !this.renderer ||
      !this.camera
    ) {
      return false;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    _lotNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    _lotRaycaster.setFromCamera(_lotNdc, this.camera);
    if (!_lotRaycaster.ray.intersectPlane(_lotGroundPlane, _lotHit)) {
      return false;
    }
    const lot = PERSONAL_CITY_BLOCKS.find(
      (b) => Math.abs(_lotHit.x - b.x) <= b.halfW && Math.abs(_lotHit.z - b.z) <= b.halfD
    );
    if (!lot) return false;
    this.personalCityBuilderOpen = true;
    this.personalCity?.setBuilderOverlayVisible(true);
    this.selectPersonalCityBlock(lot.id);
    soundSystem.playBikeBell();
    return true;
  }

  public async placePersonalCityObject(kind: string): Promise<boolean> {
    if (this.worldMode !== 'personal_city' || !this.activePersonalCity) {
      this.showNotification('Masuk ke Kota Pribadimu terlebih dahulu untuk membangun!');
      return false;
    }
    const def = CITY_BUILD_CATALOG.find((item) => item.kind === kind);
    if (!def) return false;

    const list = Array.isArray(this.saveData.personalCityObjects)
      ? [...this.saveData.personalCityObjects]
      : [];

    let targetX = 0;
    let targetZ = 0;
    let rotY = 0;

    if (def.category !== 'infrastructure') {
      const lot = this.selectedPersonalCityLotId
        ? PERSONAL_CITY_BLOCKS.find((l) => l.id === this.selectedPersonalCityLotId)
        : undefined;
      if (!lot) {
        this.personalCity?.setBuilderOverlayVisible(true);
        this.showNotification('Pilih area blok lahan (20×20m) terlebih dahulu sebelum membangun!');
        return false;
      }
      if (this.isPersonalCityLotOccupied(lot.id, list)) {
        this.personalCity?.setBuilderOverlayVisible(true);
        this.showNotification(`${lot.label} sudah terisi bangunan! Pilih blok lahan kosong lain.`);
        return false;
      }
      targetX = lot.x;
      targetZ = lot.z;
      rotY = getPersonalCityRoadFacingYaw(targetX, targetZ, list);
    } else {
      const px = this.activeVehicle ? this.activeVehicle.group.position.x : this.playerPos.x;
      const pz = this.activeVehicle ? this.activeVehicle.group.position.z : this.playerPos.z;
      const yaw = this.activeVehicle ? this.activeVehicle.group.rotation.y : this.playerYaw;
      targetX = THREE.MathUtils.clamp(Math.round((px + Math.sin(yaw) * 8) / 2) * 2, -110, 110);
      targetZ = THREE.MathUtils.clamp(Math.round((pz + Math.cos(yaw) * 8) / 2) * 2, -98, 110);
      rotY = Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2);
    }

    if (this.saveData.money < def.price) {
      this.showNotification(`Saldo tidak cukup untuk membangun ${def.nameId} (${def.price}$T)!`);
      return false;
    }

    if (this.vaultProtected && isVaultBackendConfigured()) {
      const res = await dispatchVaultAction({
        action: 'city_place_object',
        kind: def.kind,
        x: targetX,
        z: targetZ,
        rotY,
      });
      if (!res) {
        this.showNotification('Gagal terhubung ke server brankas terenkripsi. Coba lagi.');
        return false;
      }
      if (!res.ok || !res.vault) {
        this.showNotification(res.error || 'Pembangunan ditolak oleh server anti-cheat.');
        return false;
      }
      this.applyAuthoritativeVault(res.vault);
      if (def.category !== 'infrastructure') {
        this.selectedPersonalCityLotId = this.findNearestFreePersonalLotId(
          this.saveData.personalCityObjects || [],
          targetX,
          targetZ
        );
        this.hudState.selectedPersonalCityLotId = this.selectedPersonalCityLotId;
      }
      this.personalCity?.setSelectedLot(
        this.selectedPersonalCityLotId,
        this.saveData.personalCityObjects || []
      );
      this.emitHUD();
      soundSystem.playCashRegister();
      this.showNotification(`${def.emoji} ${def.nameId} dibangun menghadap jalan & disimpan terenkripsi!`);
      return true;
    }

    // Local / Guest fallback mode
    this.saveData.money -= def.price;
    const newObj: CityBuildObject = {
      objectId: `${def.kind}_${Date.now().toString(36)}`,
      category: def.category,
      kind: def.kind,
      x: targetX,
      z: targetZ,
      rotY,
      level: 1,
    };
    list.push(newObj);
    this.saveData.personalCityObjects = list;
    this.personalCity?.syncPlacedObjects(list);
    if (def.category !== 'infrastructure') {
      this.selectedPersonalCityLotId = this.findNearestFreePersonalLotId(list, targetX, targetZ);
      this.hudState.selectedPersonalCityLotId = this.selectedPersonalCityLotId;
    }
    this.personalCity?.setSelectedLot(this.selectedPersonalCityLotId, list);
    this.hudState.money = this.saveData.money;
    this.hudState.personalCityObjects = [...list];
    soundSystem.playCashRegister();
    this.showNotification(
      def.category !== 'infrastructure'
        ? `${def.emoji} ${def.nameId} dibangun dengan pintu depan menghadap jalan (-${def.price}$T)!`
        : `${def.emoji} ${def.nameId} dibangun di Kota Pribadi (-${def.price}$T)!`
    );
    this.persistProgress(true);
    this.emitHUD();
    return true;
  }

  public async upgradePersonalCityObject(objectId: string): Promise<boolean> {
    if (this.worldMode !== 'personal_city') return false;
    const list = Array.isArray(this.saveData.personalCityObjects)
      ? [...this.saveData.personalCityObjects]
      : [];
    const target = list.find((o) => o.objectId === objectId);
    if (!target) return false;
    const def = CITY_BUILD_CATALOG.find((item) => item.kind === target.kind);
    if (!def) return false;
    if (target.level >= def.maxLevel) {
      this.showNotification(`${def.nameId} sudah mencapai level maksimal (Lv.${def.maxLevel}).`);
      return false;
    }
    const upgradeCost = Math.round(def.price * target.level * 0.85);
    if (this.saveData.money < upgradeCost) {
      this.showNotification(`Saldo tidak cukup untuk upgrade (${upgradeCost}$T).`);
      return false;
    }

    if (this.vaultProtected && isVaultBackendConfigured()) {
      const res = await dispatchVaultAction({ action: 'city_upgrade_object', objectId });
      if (!res?.ok || !res.vault) {
        this.showNotification(res?.error || 'Upgrade gagal diproses server.');
        return false;
      }
      this.applyAuthoritativeVault(res.vault);
      soundSystem.playMissionComplete();
      this.showNotification(`${def.emoji} ${def.nameId} di-upgrade ke Lv.${target.level + 1}!`);
      return true;
    }

    this.saveData.money -= upgradeCost;
    target.level += 1;
    this.saveData.personalCityObjects = list;
    this.personalCity?.syncPlacedObjects(list);
    this.personalCity?.setSelectedLot(this.selectedPersonalCityLotId, list);
    this.hudState.money = this.saveData.money;
    this.hudState.personalCityObjects = [...list];
    soundSystem.playMissionComplete();
    this.showNotification(`${def.emoji} ${def.nameId} naik ke Lv.${target.level}!`);
    this.persistProgress(true);
    this.emitHUD();
    return true;
  }

  public async deletePersonalCityObject(objectId: string): Promise<boolean> {
    if (this.worldMode !== 'personal_city') return false;
    if (this.vaultProtected && isVaultBackendConfigured()) {
      const res = await dispatchVaultAction({ action: 'city_delete_object', objectId });
      if (!res?.ok || !res.vault) {
        this.showNotification(res?.error || 'Penghapusan bangunan gagal diproses server.');
        return false;
      }
      const refund = typeof res.actionResult?.refund === 'number' ? res.actionResult.refund : 0;
      this.applyAuthoritativeVault(res.vault);
      soundSystem.playCashRegister();
      this.showNotification(`Bangunan dibongkar · Refund +${refund}$T.`);
      return true;
    }

    const list = Array.isArray(this.saveData.personalCityObjects)
      ? [...this.saveData.personalCityObjects]
      : [];
    const idx = list.findIndex((o) => o.objectId === objectId);
    if (idx === -1) return false;
    const [removed] = list.splice(idx, 1);
    const def = CITY_BUILD_CATALOG.find((item) => item.kind === removed.kind);
    const refund = def ? Math.round(def.price * 0.5) : 0;
    this.saveData.money += refund;
    this.saveData.personalCityObjects = list;
    this.personalCity?.syncPlacedObjects(list);
    this.personalCity?.setSelectedLot(this.selectedPersonalCityLotId, list);
    this.hudState.money = this.saveData.money;
    this.hudState.personalCityObjects = [...list];
    soundSystem.playCashRegister();
    this.showNotification(`Bangunan dibongkar · Refund +${refund}$T.`);
    this.persistProgress(true);
    this.emitHUD();
    return true;
  }

  public async collectPersonalCityRent(): Promise<boolean> {
    if (this.worldMode !== 'personal_city') return false;
    if (this.vaultProtected && isVaultBackendConfigured()) {
      const res = await dispatchVaultAction({ action: 'city_collect_rent' });
      if (!res?.ok || !res.vault) {
        this.showNotification(res?.error || 'Belum bisa mengambil pajak/sewa kota.');
        return false;
      }
      const earned = typeof res.actionResult?.rentCollected === 'number' ? res.actionResult.rentCollected : 0;
      this.applyAuthoritativeVault(res.vault);
      soundSystem.playCashRegister();
      this.showNotification(`Pendapatan sewa Kota Pribadi +${earned}$T berhasil masuk brankas!`);
      return true;
    }

    const list = this.saveData.personalCityObjects || [];
    let rent = 0;
    for (const o of list) {
      const def = CITY_BUILD_CATALOG.find((item) => item.kind === o.kind);
      if (def) rent += def.rentPerCycle * Math.max(1, o.level);
    }
    if (rent <= 0) {
      this.showNotification('Bangun rumah atau toko terlebih dahulu untuk menerima pendapatan sewa!');
      return false;
    }
    this.saveData.money += rent;
    this.hudState.money = this.saveData.money;
    soundSystem.playCashRegister();
    this.showNotification(`Pendapatan sewa Kota Pribadi +${rent}$T!`);
    this.persistProgress(true);
    this.emitHUD();
    return true;
  }

  public returnToAdventureCity() {
    this.cancelFishing();
    if (this.ridingDriverUid) this.exitPassengerRide();
    this.worldMode = 'adventure_city';
    this.activePersonalCity = null;
    this.personalCityBuilderOpen = false;
    this.personalCity?.setBuilderOverlayVisible(false);
    this.adventureRoot.visible = true;
    this.personalCityRoot.visible = false;
    this.portalTriggerCooldown = 4.5;

    const sx = ADVENTURE_TUNNEL_SPAWN_EXIT.x;
    const sz = ADVENTURE_TUNNEL_SPAWN_EXIT.z;
    const sy = this.world.getGroundHeight(sx, sz);

    if (this.activeVehicle) {
      if (this.activeVehicle.group.parent !== this.scene) {
        this.scene.add(this.activeVehicle.group);
      }
      this.activeVehicle.speed = 0;
      this.activeVehicle.group.visible = true;
      this.activeVehicle.group.position.set(sx, sy, sz);
      this.activeVehicle.group.rotation.y = ADVENTURE_TUNNEL_SPAWN_EXIT.yaw;
    }

    this.playerPos.set(sx, sy, sz);
    this.playerYaw = ADVENTURE_TUNNEL_SPAWN_EXIT.yaw;
    this.camYaw = ADVENTURE_TUNNEL_SPAWN_EXIT.yaw;
    this.playerVelY = 0;
    this.isGrounded = true;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;

    this.hudState.worldMode = 'adventure_city';
    this.hudState.activePersonalCity = null;
    this.hudState.currentCityCode = 'K0';
    this.hudState.currentCityName = 'Adventure City';
    this.hudState.activeModal = 'none';

    soundSystem.playBikeBell();
    this.showNotification('Kembali ke Adventure City (Kota Utama) melalui Terowongan Lembah Gelap!');
    this.persistProgress(true);
    this.emitHUD();
  }

  public setLocalPlayerUid(uid: string) {
    this.localPlayerUid = uid;
    if (!uid) {
      const savedCustom = (this.saveData.settings?.username || '')
        .replace(/[\r\n\t]+/g, ' ')
        .trim()
        .slice(0, 24);
      this.localPlayerName = savedCustom;
      this.localChatText = '';
      this.localChatAtMs = 0;
      if (savedCustom) {
        this.ensureLocalLabelSprite();
        this.lastLocalLabelKey = '';
        this.drawLocalLabel();
      } else if (this.localLabelSprite) {
        this.localLabelSprite.visible = false;
      }
    }
  }

  public setLocalPlayerIdentity(uid: string, displayName: string) {
    this.localPlayerUid = uid;
    const savedCustom = (this.saveData.settings?.username || '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 24);
    const clean = (displayName || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60);
    const effectiveName = savedCustom || (uid ? clean || 'Pemain' : '');
    this.localPlayerName = effectiveName;
    if (!effectiveName) {
      this.localChatText = '';
      this.localChatAtMs = 0;
      if (this.localLabelSprite) this.localLabelSprite.visible = false;
      return;
    }
    this.ensureLocalLabelSprite();
    this.lastLocalLabelKey = '';
    this.drawLocalLabel();
  }

  public setLocalChatBubble(text: string) {
    const clean = (text || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80);
    this.localChatText = clean;
    this.localChatAtMs = clean ? Date.now() : 0;
    if (this.localPlayerUid) {
      this.ensureLocalLabelSprite();
      this.drawLocalLabel();
    }
  }

  private ensureLocalLabelSprite() {
    if (this.localLabelSprite) return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.8, 0.7, 1);
    sprite.visible = false;
    this.scene.add(sprite);
    this.localLabelCanvas = canvas;
    this.localLabelCtx = ctx;
    this.localLabelTex = tex;
    this.localLabelSprite = sprite;
  }

  private drawLocalLabel() {
    if (!this.localLabelCtx || !this.localLabelCanvas || !this.localLabelTex || !this.localPlayerName) return;
    const now = Date.now();
    const activeChat = this.localChatText && now - this.localChatAtMs < 9000 ? this.localChatText : '';
    const key = `${this.localPlayerName}|${activeChat}`;
    if (this.lastLocalLabelKey === key) return;
    this.lastLocalLabelKey = key;

    const ctx = this.localLabelCtx;
    const canvas = this.localLabelCanvas;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (activeChat) {
      ctx.font = '500 22px system-ui, -apple-system, "Segoe UI", sans-serif';
      const chatText = activeChat.slice(0, 42);
      const chatW = Math.min(460, ctx.measureText(chatText).width + 32);
      const chatX = (canvas.width - chatW) * 0.5;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.beginPath();
      ctx.roundRect(chatX, 14, chatW, 42, 14);
      ctx.fill();
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(chatText, canvas.width * 0.5, 35, chatW - 20);
    }

    ctx.font = '300 20px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = 'rgba(9, 13, 22, 0.85)';
    ctx.strokeText(this.localPlayerName, canvas.width * 0.5, 96, 460);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(this.localPlayerName, canvas.width * 0.5, 96, 460);

    this.localLabelTex.needsUpdate = true;
  }

  public setPresenceTickCallback(cb: ((snap: LocalPresenceSnapshot) => void) | null) {
    this.onPresenceTick = cb;
  }

  private forcePresencePublish() {
    if (!this.onPresenceTick) return;
    this.presenceTickTimer = 0;
    this.onPresenceTick(this.getLocalPresenceSnapshot());
  }

  private getPassengerSeatsOnDriver(driverUid: string, maxP: number): {
    count: number;
    takenSeats: Set<number>;
    firstFreeSeat: number | null;
  } {
    const takenSeats = new Set<number>();
    if (driverUid && this.ridingDriverUid && this.ridingDriverUid === driverUid) {
      takenSeats.add(Math.max(0, Math.min(Math.max(0, maxP - 1), this.ridingSeatIndex)));
    }
    if (driverUid) {
      for (const actor of this.remotePlayers.values()) {
        if (actor.passengerOfUid === driverUid) {
          takenSeats.add(Math.max(0, Math.min(Math.max(0, maxP - 1), actor.passengerSeatIndex)));
        }
      }
    }
    let firstFreeSeat: number | null = null;
    for (let i = 0; i < maxP; i++) {
      if (!takenSeats.has(i)) {
        firstFreeSeat = i;
        break;
      }
    }
    return { count: takenSeats.size, takenSeats, firstFreeSeat };
  }

  private colorStringToHexNumber(raw: string | undefined, fallback: number): number {
    if (!raw || typeof raw !== 'string') return fallback;
    const cleaned = raw.replace('#', '').trim();
    const parsed = parseInt(cleaned, 16);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  public getLocalPresenceSnapshot(): LocalPresenceSnapshot {
    const cfg = this.saveData.characterConfig;
    const shirtColor = cfg?.clothing?.top?.colors?.primary
      ? this.colorStringToHexNumber(cfg.clothing.top.colors.primary, this.saveData.character.shirtColor)
      : this.saveData.character.shirtColor;
    const pantsColor = cfg?.clothing?.bottom?.colors?.primary
      ? this.colorStringToHexNumber(cfg.clothing.bottom.colors.primary, this.saveData.character.pantsColor)
      : this.saveData.character.pantsColor;
    const skinColor = cfg?.skinColor
      ? this.colorStringToHexNumber(cfg.skinColor, this.saveData.character.skinColor)
      : this.saveData.character.skinColor;
    const avatarCode = encodeCompactAvatarCode(cfg);
    const compactChar = sanitizeCompactCharacterConfig(cfg);
    const customUsername = this.saveData.settings?.username?.trim();
    const displayName = customUsername || this.localPlayerName || undefined;

    if (this.ridingDriverUid) {
      const driver = this.remotePlayers.get(this.ridingDriverUid);
      const ridePos = driver ? driver.currentPos : this.playerPos;
      const rideYaw = driver ? driver.currentYaw : this.playerYaw;
      return {
        displayName,
        worldMode: this.worldMode,
        cityId: this.worldMode === 'personal_city' ? this.activePersonalCity?.cityId || 'personal_city' : 'adventure_city',
        x: ridePos.x,
        y: ridePos.y,
        z: ridePos.z,
        yaw: rideYaw,
        speedKmh: driver ? driver.speedKmh : 0,
        vehicleType: null,
        passengerOfUid: this.ridingDriverUid,
        passengerSeatIndex: this.ridingSeatIndex,
        isMoving: false,
        shirtColor,
        pantsColor,
        skinColor,
        avatarCode,
        characterConfig: compactChar,
        level: this.saveData.level ?? 1,
        personalCityId: this.saveData.personalCityId || 'city_local_preview',
      };
    }

    const actorPos = this.activeVehicle ? this.activeVehicle.group.position : this.playerPos;
    const actorYaw = this.activeVehicle ? this.activeVehicle.group.rotation.y : this.playerYaw;
    const speedKmh = this.activeVehicle
      ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6)
      : this.playerIsMovingNow
        ? Math.max(8, Math.round(this.playerMoveSpeedMs * 3.6))
        : 0;

    return {
      displayName,
      worldMode: this.worldMode,
      cityId: this.worldMode === 'personal_city' ? this.activePersonalCity?.cityId || 'personal_city' : 'adventure_city',
      x: actorPos.x,
      y: actorPos.y,
      z: actorPos.z,
      yaw: actorYaw,
      speedKmh,
      vehicleType: this.activeVehicle ? this.activeVehicle.type : null,
      passengerOfUid: null,
      passengerSeatIndex: 0,
      isMoving: this.playerIsMovingNow || speedKmh > 1,
      shirtColor,
      pantsColor,
      skinColor,
      avatarCode,
      characterConfig: compactChar,
      level: this.saveData.level ?? 1,
      personalCityId: this.saveData.personalCityId || 'city_local_preview',
    };
  }

  private resolveRemoteCharacterConfig(state: RemotePlayerState): {
    config: CharacterConfig;
    avatarSig: string;
  } {
    if (state.characterConfig) {
      const cfg = cloneStudioCharacterConfig(state.characterConfig);
      cfg.skinColor = hexNumberToCss(state.skinColor, cfg.skinColor);
      cfg.clothing.top.colors.primary = hexNumberToCss(state.shirtColor, cfg.clothing.top.colors.primary);
      cfg.clothing.bottom.colors.primary = hexNumberToCss(state.pantsColor, cfg.clothing.bottom.colors.primary);
      const avatarSig = `full|${encodeCompactAvatarCode(cfg)}|${cfg.updatedAt || ''}|${state.shirtColor}|${state.pantsColor}|${state.skinColor}`;
      return { config: cfg, avatarSig };
    }
    const cfg = decodeCompactAvatarCode(state.avatarCode, {
      shirtColor: state.shirtColor,
      pantsColor: state.pantsColor,
      skinColor: state.skinColor,
    });
    const avatarSig = `code|${state.avatarCode || ''}|${state.shirtColor}|${state.pantsColor}|${state.skinColor}`;
    return { config: cfg, avatarSig };
  }

  private drawRemoteLabel(actor: RemotePlayerActor) {
    const ctx = actor.labelCtx;
    if (!ctx) return;
    const now = Date.now();
    const activeChat = actor.chatText && now - actor.chatAtMs < 9000 ? actor.chatText : '';
    const key = `${actor.displayName}|${actor.vehicleType || 'foot'}|${actor.passengerOfUid || ''}|${activeChat}`;
    if (actor.lastLabelKey === key) return;
    actor.lastLabelKey = key;

    const canvas = actor.labelCanvas;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (activeChat) {
      ctx.font = '500 22px system-ui, -apple-system, "Segoe UI", sans-serif';
      const chatText = activeChat.slice(0, 42);
      const chatW = Math.min(460, ctx.measureText(chatText).width + 32);
      const chatX = (canvas.width - chatW) * 0.5;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.beginPath();
      ctx.roundRect(chatX, 14, chatW, 42, 14);
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(chatText, canvas.width * 0.5, 35, chatW - 20);
    }

    ctx.font = '300 20px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = 'rgba(9, 13, 22, 0.85)';
    ctx.strokeText(actor.displayName, canvas.width * 0.5, 96, 460);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(actor.displayName, canvas.width * 0.5, 96, 460);

    actor.labelTex.needsUpdate = true;
    actor.labelSprite.position.y = actor.vehicleType || actor.passengerOfUid ? 3.0 : 2.55;
  }

  private createRemotePlayerActor(state: RemotePlayerState): RemotePlayerActor {
    const root = new THREE.Group();
    const { config, avatarSig } = this.resolveRemoteCharacterConfig(state);
    let rig: WorldPlayerRig;
    try {
      rig = buildWorldPlayerRig(config, false);
    } catch {
      rig = buildWorldPlayerRig(DEFAULT_CHARACTER_CONFIG, false);
    }
    root.add(rig.root);

    // Subtle ground beacon ring so real online players stand out clearly from NPCs
    const ringGeo = new THREE.RingGeometry(0.62, 0.86, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beaconRing = new THREE.Mesh(ringGeo, ringMat);
    beaconRing.rotation.x = -Math.PI / 2;
    beaconRing.position.y = 0.08;
    beaconRing.name = 'mp_beacon_ring';
    root.add(beaconRing);

    let vehicleMesh: VehicleInstance | null = null;
    if (state.vehicleType) {
      const spec = VEHICLE_SPECS[state.vehicleType];
      vehicleMesh = createVehicleMesh(
        state.vehicleType,
        spec?.color ?? 0x3b82f6,
        `mp_${state.uid}`,
        { hasNpcRider: false }
      );
      root.add(vehicleMesh.group);
      rig.root.visible = vehicleMesh.hasOpenCabin;
    }

    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 512;
    labelCanvas.height = 128;
    const labelCtx = labelCanvas.getContext('2d');
    const labelTex = new THREE.CanvasTexture(labelCanvas);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const labelMat = new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthWrite: false });
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.scale.set(2.8, 0.7, 1);
    labelSprite.position.set(0, 2.55, 0);
    root.add(labelSprite);

    root.position.set(state.x, state.y, state.z);
    root.rotation.y = state.yaw;
    this.scene.add(root);

    const nowMs = performance.now();
    const packetSig = `${state.x}|${state.y}|${state.z}|${state.yaw}|${state.isMoving ? 1 : 0}|${state.speedKmh}|${state.vehicleType || ''}|${state.worldMode}|${state.cityId}`;
    const actor: RemotePlayerActor = {
      uid: state.uid,
      root,
      rig,
      avatarSig,
      vehicleMesh,
      vehicleType: state.vehicleType,
      labelSprite,
      labelCanvas,
      labelCtx,
      labelTex,
      lastLabelKey: '',
      targetPos: new THREE.Vector3(state.x, state.y, state.z),
      rawTargetPos: new THREE.Vector3(state.x, state.y, state.z),
      predictedPos: new THREE.Vector3(state.x, state.y, state.z),
      estVel: new THREE.Vector3(
        state.isMoving ? Math.sin(state.yaw) * Math.min(20, (state.speedKmh || 18) / 3.6) : 0,
        0,
        state.isMoving ? Math.cos(state.yaw) * Math.min(20, (state.speedKmh || 18) / 3.6) : 0
      ),
      lastPacketLocalMs: nowMs,
      lastPacketSig: packetSig,
      packetIntervalMs: 250,
      targetYaw: state.yaw,
      currentPos: new THREE.Vector3(state.x, state.y, state.z),
      currentYaw: state.yaw,
      walkPhase: Math.random() * 6,
      isMoving: state.isMoving,
      worldMode: state.worldMode,
      cityId: state.cityId,
      shirtColor: state.shirtColor,
      pantsColor: state.pantsColor,
      skinColor: state.skinColor,
      displayName: state.displayName,
      level: state.level,
      chatText: state.chatText,
      chatAtMs: state.chatAtMs,
      passengerOfUid: state.passengerOfUid ?? null,
      passengerSeatIndex: state.passengerSeatIndex ?? 0,
      speedKmh: state.speedKmh ?? 0,
    };
    this.drawRemoteLabel(actor);
    return actor;
  }

  private disposeRemotePlayerActor(actor: RemotePlayerActor) {
    actor.rig.root.parent?.remove(actor.rig.root);
    const beacon = actor.root.getObjectByName('mp_beacon_ring') as THREE.Mesh | undefined;
    if (beacon) {
      beacon.geometry.dispose();
      (beacon.material as THREE.Material).dispose();
    }
    this.scene.remove(actor.root);
    disposeWorldPlayerRig(actor.rig);
    actor.labelTex.dispose();
    actor.labelSprite.material.dispose();
  }

  public setRemotePlayers(players: RemotePlayerState[]) {
    const activeIds = new Set<string>();
    let sameWorldCount = 0;
    const localCityId = this.activePersonalCity?.cityId || '';
    const nowMs = performance.now();

    for (const p of players) {
      activeIds.add(p.uid);
      const inSameWorld =
        p.worldMode === this.worldMode &&
        (this.worldMode === 'adventure_city' || p.cityId === localCityId);
      if (inSameWorld) sameWorldCount++;

      let actor = this.remotePlayers.get(p.uid);
      if (!actor) {
        actor = this.createRemotePlayerActor(p);
        actor.lastPacketLocalMs = nowMs;
        this.remotePlayers.set(p.uid, actor);
      } else {
        const nextSig = `${p.x}|${p.y}|${p.z}|${p.yaw}|${p.isMoving ? 1 : 0}|${p.speedKmh}|${p.vehicleType || ''}|${p.worldMode}|${p.cityId}`;
        if (nextSig !== actor.lastPacketSig) {
          const prevRawX = actor.rawTargetPos.x;
          const prevRawY = actor.rawTargetPos.y;
          const prevRawZ = actor.rawTargetPos.z;
          const dx = p.x - prevRawX;
          const dy = p.y - prevRawY;
          const dz = p.z - prevRawZ;
          const jumpDistSq = dx * dx + dy * dy + dz * dz;
          const elapsedSec = Math.max(0.06, Math.min(2.0, (nowMs - actor.lastPacketLocalMs) / 1000));

          if (jumpDistSq > 900 || actor.worldMode !== p.worldMode || actor.cityId !== p.cityId) {
            actor.currentPos.set(p.x, p.y, p.z);
            actor.predictedPos.set(p.x, p.y, p.z);
            actor.estVel.set(0, 0, 0);
            actor.currentYaw = p.yaw;
          } else {
            const maxExpectedSpeed = p.vehicleType ? 55 : 22;
            const invT = 1 / elapsedSec;
            let vx = dx * invT;
            let vy = dy * invT;
            let vz = dz * invT;
            const horizMag = Math.hypot(vx, vz);
            if (horizMag > maxExpectedSpeed) {
              const s = maxExpectedSpeed / horizMag;
              vx *= s;
              vz *= s;
            }
            if (Math.abs(vy) > 18) vy = Math.sign(vy) * 18;

            if (!p.isMoving && horizMag < 0.4) {
              actor.estVel.multiplyScalar(0.15);
            } else if (horizMag < 0.2 && p.isMoving && p.speedKmh > 2) {
              const fallbackSpeed = Math.min(maxExpectedSpeed, p.speedKmh / 3.6);
              actor.estVel.set(Math.sin(p.yaw) * fallbackSpeed, 0, Math.cos(p.yaw) * fallbackSpeed);
            } else {
              actor.estVel.x = THREE.MathUtils.lerp(actor.estVel.x, vx, 0.72);
              actor.estVel.y = THREE.MathUtils.lerp(actor.estVel.y, vy, 0.5);
              actor.estVel.z = THREE.MathUtils.lerp(actor.estVel.z, vz, 0.72);
            }

            if (jumpDistSq > 0.002) {
              actor.packetIntervalMs = THREE.MathUtils.clamp(
                THREE.MathUtils.lerp(actor.packetIntervalMs, elapsedSec * 1000, 0.35),
                75,
                1100
              );
            }
          }

          actor.rawTargetPos.set(p.x, p.y, p.z);
          actor.targetPos.set(p.x, p.y, p.z);
          actor.lastPacketLocalMs = nowMs;
          actor.lastPacketSig = nextSig;
        }
        actor.targetYaw = p.yaw;
        actor.isMoving = p.isMoving;
        actor.worldMode = p.worldMode;
        actor.cityId = p.cityId;
        actor.displayName = p.displayName;
        actor.level = p.level;
        actor.shirtColor = p.shirtColor;
        actor.pantsColor = p.pantsColor;
        actor.skinColor = p.skinColor;
        actor.chatText = p.chatText;
        actor.chatAtMs = p.chatAtMs;
        actor.passengerOfUid = p.passengerOfUid ?? null;
        actor.passengerSeatIndex = p.passengerSeatIndex ?? 0;
        actor.speedKmh = p.speedKmh ?? 0;

        const { config: nextCharCfg, avatarSig: nextAvatarSig } = this.resolveRemoteCharacterConfig(p);
        if (actor.avatarSig !== nextAvatarSig) {
          const oldParent = actor.rig.root.parent;
          const prevPos = actor.rig.root.position.clone();
          const prevRot = actor.rig.root.rotation.clone();
          oldParent?.remove(actor.rig.root);
          disposeWorldPlayerRig(actor.rig);
          try {
            actor.rig = buildWorldPlayerRig(nextCharCfg, false);
          } catch {
            actor.rig = buildWorldPlayerRig(DEFAULT_CHARACTER_CONFIG, false);
          }
          actor.avatarSig = nextAvatarSig;
          actor.rig.root.position.copy(prevPos);
          actor.rig.root.rotation.copy(prevRot);
          actor.rig.root.visible =
            Boolean(p.passengerOfUid) ||
            !actor.vehicleMesh ||
            actor.vehicleMesh.hasOpenCabin;
          (oldParent ?? actor.root).add(actor.rig.root);
        }

        if (actor.vehicleType !== p.vehicleType) {
          if (actor.rig.root.parent !== actor.root) {
            actor.rig.root.parent?.remove(actor.rig.root);
            actor.root.add(actor.rig.root);
          }
          if (actor.vehicleMesh) {
            actor.root.remove(actor.vehicleMesh.group);
            actor.vehicleMesh = null;
          }
          actor.vehicleType = p.vehicleType;
          if (p.vehicleType) {
            const spec = VEHICLE_SPECS[p.vehicleType];
            actor.vehicleMesh = createVehicleMesh(
              p.vehicleType,
              spec?.color ?? 0x3b82f6,
              `mp_${p.uid}`,
              { hasNpcRider: false }
            );
            actor.root.add(actor.vehicleMesh.group);
            actor.rig.root.visible = Boolean(p.passengerOfUid) || actor.vehicleMesh.hasOpenCabin;
          } else {
            actor.rig.root.visible = true;
          }
        }
      }
    }

    for (const [uid, actor] of this.remotePlayers.entries()) {
      if (!activeIds.has(uid)) {
        if (this.ridingDriverUid === uid) {
          this.exitPassengerRide('Pengemudi keluar dari kota.');
        }
        this.disposeRemotePlayerActor(actor);
        this.remotePlayers.delete(uid);
      }
    }

    // Refresh labels after all actors are updated so driver seat occupancy counts stay in sync
    for (const actor of this.remotePlayers.values()) {
      this.drawRemoteLabel(actor);
    }

    if (this.hudState.onlinePlayerCount !== sameWorldCount) {
      this.hudState.onlinePlayerCount = sameWorldCount;
      this.emitHUD();
    }
  }

  private updateRemotePlayersFrame(dt: number) {
    this.remoteAnimElapsed += Math.min(dt, 0.05);

    // 0. Keep local player's overhead identity badge positioned cleanly in 3rd-person view
    if (this.localLabelSprite && this.localPlayerName) {
      const hiddenInsideTransit =
        this.inTrain ||
        this.inExpressTrain ||
        this.inCableCar ||
        (this.inFerrisWheel && this.cameraMode !== 'far_chase');
      const showLocalBadge =
        !this.hideCharacter &&
        this.hudState.activeModal !== 'character' &&
        !hiddenInsideTransit;
      this.localLabelSprite.visible = showLocalBadge;
      if (showLocalBadge) {
        const anchorPos = this.activeVehicle ? this.activeVehicle.group.position : this.playerPos;
        const yOff = this.activeVehicle || this.ridingDriverUid ? 3.0 : 2.55;
        this.localLabelSprite.position.set(anchorPos.x, anchorPos.y + yOff, anchorPos.z);
        this.drawLocalLabel();
      }
    }

    const frameNowMs = performance.now();
    const posSmooth = 1 - Math.exp(-15 * dt);
    const rotSmooth = 1 - Math.exp(-16 * dt);
    const localCityId = this.activePersonalCity?.cityId || '';

    // 1. Dead-reckon & smoothly interpolate remote drivers/walkers at full render FPS
    for (const actor of this.remotePlayers.values()) {
      const visible =
        actor.worldMode === this.worldMode &&
        (this.worldMode === 'adventure_city' || actor.cityId === localCityId);
      actor.root.visible = visible;
      if (!visible) continue;

      const timeSincePacketSec = Math.max(0, (frameNowMs - actor.lastPacketLocalMs) / 1000);
      const maxLeadSec = actor.isMoving
        ? Math.min(0.65, Math.max(0.16, (actor.packetIntervalMs / 1000) * 1.15))
        : 0;
      const leadSec = Math.min(timeSincePacketSec, maxLeadSec);

      actor.predictedPos.set(
        actor.rawTargetPos.x + actor.estVel.x * leadSec,
        actor.rawTargetPos.y + actor.estVel.y * leadSec,
        actor.rawTargetPos.z + actor.estVel.z * leadSec
      );

      if (actor.currentPos.distanceToSquared(actor.predictedPos) > 900) {
        actor.currentPos.copy(actor.predictedPos);
      } else {
        actor.currentPos.lerp(actor.predictedPos, posSmooth);
      }

      if (timeSincePacketSec > maxLeadSec + 0.15) {
        actor.estVel.multiplyScalar(Math.exp(-8 * dt));
      }

      let diffYaw = actor.targetYaw - actor.currentYaw;
      while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
      while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
      actor.currentYaw += diffYaw * rotSmooth;

      actor.root.position.copy(actor.currentPos);
      actor.root.rotation.y = actor.currentYaw;

      if (actor.vehicleMesh && actor.vehicleType) {
        if (actor.isMoving) {
          const spinRate = Math.max(4, (actor.speedKmh || 24) * 0.32) * dt;
          for (const w of actor.vehicleMesh.wheels) {
            w.rotation.x += spinRate;
          }
        }
        if (actor.vehicleType === 'helicopter' && actor.vehicleMesh.mainRotorPivot) {
          actor.vehicleMesh.mainRotorPivot.rotation.y += 18 * dt;
          if (actor.vehicleMesh.tailRotorPivot) {
            actor.vehicleMesh.tailRotorPivot.rotation.x += 28 * dt;
          }
          actor.vehicleMesh.group.rotation.x = THREE.MathUtils.damp(actor.vehicleMesh.group.rotation.x, 0, 10, dt);
          actor.vehicleMesh.group.rotation.z = THREE.MathUtils.damp(actor.vehicleMesh.group.rotation.z, 0, 10, dt);
        } else if (actor.vehicleType !== 'boat' && actor.vehicleType !== 'jetski') {
          const rSlope = this.computeRoadSlopeAlignment(
            actor.currentPos.x,
            actor.currentPos.z,
            actor.currentPos.y,
            actor.currentYaw,
            actor.vehicleMesh.halfLength,
            actor.vehicleMesh.halfWidth
          );
          actor.vehicleMesh.group.rotation.x = THREE.MathUtils.damp(actor.vehicleMesh.group.rotation.x, rSlope.pitch, 14, dt);
          actor.vehicleMesh.group.rotation.z = THREE.MathUtils.damp(actor.vehicleMesh.group.rotation.z, rSlope.roll, 12, dt);
        }
      }
    }

    // 2. Position every remote player rig (riding passenger, open-cabin driver, or walking)
    for (const actor of this.remotePlayers.values()) {
      if (!actor.root.visible) continue;
      try {
        if (actor.passengerOfUid) {
          let hostBodyGroup: THREE.Group | null = null;
          let hostType: VehicleType | null = null;
          let hostPos: THREE.Vector3 | null = null;
          let hostYaw = 0;

          if (this.localPlayerUid && actor.passengerOfUid === this.localPlayerUid && this.activeVehicle) {
            hostBodyGroup = this.activeVehicle.bodyGroup;
            hostType = this.activeVehicle.type;
            hostPos = this.activeVehicle.group.position;
            hostYaw = this.activeVehicle.group.rotation.y;
          } else {
            const hostActor = this.remotePlayers.get(actor.passengerOfUid);
            if (hostActor && hostActor.root.visible && hostActor.vehicleType && hostActor.vehicleMesh) {
              hostBodyGroup = hostActor.vehicleMesh.bodyGroup;
              hostType = hostActor.vehicleType;
              hostPos = hostActor.currentPos;
              hostYaw = hostActor.currentYaw;
            }
          }

          const seatCfg = hostType ? VEHICLE_SEAT_CONFIG[hostType] : null;
          if (hostBodyGroup && hostPos && seatCfg && seatCfg.passengers.length > 0) {
            const sIdx = Math.max(0, Math.min(seatCfg.passengers.length - 1, actor.passengerSeatIndex));
            const slot = seatCfg.passengers[sIdx];
            if (actor.rig.root.parent !== hostBodyGroup) {
              actor.rig.root.parent?.remove(actor.rig.root);
              hostBodyGroup.add(actor.rig.root);
            }
            actor.rig.root.visible = true;
            actor.rig.contactShadow.visible = false;
            actor.rig.root.scale.setScalar(1.48);
            actor.rig.root.position.set(slot.x, slot.y, slot.z);
            actor.rig.root.rotation.set(0, slot.yaw ?? 0, 0);
            actor.rig.controller.update(dt, this.remoteAnimElapsed, {
              isMoving: false,
              isSprinting: false,
              isGrounded: true,
              velY: 0,
              isSitting: false,
              isSleeping: false,
              isCarrying: false,
              isInVehicle: true,
              isFishing: false,
              speedRatio: 0,
              inStudio: false,
            });
            poseVehicleCharacterRig(actor.rig, slot.pose);

            actor.root.position.copy(hostPos);
            actor.root.rotation.y = hostYaw;
            actor.labelSprite.position.set(slot.x, slot.y + 2.15, slot.z);
            if (actor.chatText && Date.now() - actor.chatAtMs >= 9000) {
              this.drawRemoteLabel(actor);
            }
            continue;
          }
        }

        if (actor.vehicleType && actor.vehicleMesh) {
          const seatCfg = VEHICLE_SEAT_CONFIG[actor.vehicleType];
          if (actor.vehicleMesh.hasOpenCabin && seatCfg) {
            const slot = seatCfg.driver;
            if (actor.rig.root.parent !== actor.vehicleMesh.bodyGroup) {
              actor.rig.root.parent?.remove(actor.rig.root);
              actor.vehicleMesh.bodyGroup.add(actor.rig.root);
            }
            actor.rig.root.visible = true;
            actor.rig.contactShadow.visible = false;
            actor.rig.root.scale.setScalar(1.48);
            actor.rig.root.position.set(slot.x, slot.y, slot.z);
            actor.rig.root.rotation.set(0, slot.yaw ?? 0, 0);
            actor.rig.controller.update(dt, this.remoteAnimElapsed, {
              isMoving: false,
              isSprinting: false,
              isGrounded: true,
              velY: 0,
              isSitting: false,
              isSleeping: false,
              isCarrying: false,
              isInVehicle: true,
              isFishing: false,
              speedRatio: 0,
              inStudio: false,
            });
            poseVehicleCharacterRig(actor.rig, slot.pose);
            actor.labelSprite.position.set(0, 3.0, 0);
          } else {
            actor.rig.root.visible = false;
            actor.labelSprite.position.set(0, 3.0, 0);
          }
        } else {
          if (actor.rig.root.parent !== actor.root) {
            actor.rig.root.parent?.remove(actor.rig.root);
            actor.root.add(actor.rig.root);
          }
          actor.rig.root.visible = true;
          actor.rig.contactShadow.visible = true;
          actor.rig.root.scale.setScalar(CHARACTER_WORLD_SCALE);
          actor.rig.root.position.set(0, 0, 0);
          actor.rig.root.rotation.set(0, 0, 0);
          actor.labelSprite.position.set(0, 2.55, 0);
          const activeVisualSpeed = Math.hypot(actor.estVel.x, actor.estVel.z);
          const visuallyMoving = actor.isMoving || activeVisualSpeed > 0.45;
          actor.rig.controller.update(dt, this.remoteAnimElapsed, {
            isMoving: visuallyMoving,
            isSprinting: visuallyMoving && (actor.speedKmh > 32 || activeVisualSpeed > 9.5),
            isGrounded: true,
            velY: 0,
            isSitting: false,
            isSleeping: false,
            isCarrying: false,
            isInVehicle: false,
            isFishing: false,
            speedRatio: visuallyMoving ? Math.max(0.45, Math.min(1, (actor.speedKmh || 20) / 50)) : 0,
            inStudio: false,
          });
        }

        if (actor.chatText && Date.now() - actor.chatAtMs >= 9000) {
          this.drawRemoteLabel(actor);
        }
      } catch {
        // Ensure failed animation step never leaves remote character invisible
        if (actor.rig.root.parent !== actor.root && !actor.vehicleType) {
          actor.rig.root.parent?.remove(actor.rig.root);
          actor.root.add(actor.rig.root);
        }
        actor.rig.root.visible = !actor.vehicleMesh || actor.vehicleMesh.hasOpenCabin || Boolean(actor.passengerOfUid);
        actor.rig.root.scale.setScalar(actor.vehicleType ? 1.48 : CHARACTER_WORLD_SCALE);
      }
    }

    // 3. Keep local player rig & position locked onto driver's vehicle while riding as passenger
    if (this.ridingDriverUid) {
      const driverActor = this.remotePlayers.get(this.ridingDriverUid);
      const validDriver =
        driverActor &&
        driverActor.root.visible &&
        driverActor.vehicleType &&
        driverActor.vehicleMesh &&
        !driverActor.passengerOfUid &&
        getVehicleMaxPassengers(driverActor.vehicleType) > 0;

      if (!validDriver) {
        this.exitPassengerRide('Pengemudi turun dari kendaraan — kamu turun dengan aman.');
        return;
      }

      const seatCfg = VEHICLE_SEAT_CONFIG[driverActor.vehicleType!];
      if (!seatCfg || seatCfg.passengers.length === 0) {
        this.exitPassengerRide('Kursi boncengan tidak tersedia.');
        return;
      }
      const slotIdx = Math.max(0, Math.min(seatCfg.passengers.length - 1, this.ridingSeatIndex));
      const slot = seatCfg.passengers[slotIdx];
      this.playerPos.copy(driverActor.currentPos);
      this.playerYaw = driverActor.currentYaw;
      this.playerVelY = 0;
      this.isGrounded = true;

      if (this.playerRig.root.parent !== driverActor.vehicleMesh!.bodyGroup) {
        this.playerRig.root.parent?.remove(this.playerRig.root);
        driverActor.vehicleMesh!.bodyGroup.add(this.playerRig.root);
      }
      this.playerRig.contactShadow.visible = false;
      this.playerRig.root.scale.setScalar(1.48);
      this.playerRig.root.position.set(slot.x, slot.y, slot.z);
      this.playerRig.root.rotation.set(0, slot.yaw ?? 0, 0);
      this.playerRig.root.visible = !this.hideCharacter;
      poseVehicleCharacterRig(this.playerRig, slot.pose);

      const maxP = getVehicleMaxPassengers(driverActor.vehicleType!);
      const { count } = this.getPassengerSeatsOnDriver(driverActor.uid, maxP);
      this.hudState.speedKmh = driverActor.speedKmh;
      this.hudState.activeVehicleName = VEHICLE_SPECS[driverActor.vehicleType!]?.name || driverActor.vehicleType!;
      this.hudState.passengerCount = count;
      this.hudState.maxPassengers = maxP;
    }
  }

  public teleportNearPlayer(targetX: number, targetZ: number, targetName?: string) {
    if (this.inTrain) this.exitTrain();
    if (this.inExpressTrain) this.exitExpressTrain();
    if (this.inCableCar) this.exitCableCar();
    if (this.inFerrisWheel || this.activeParkRide) this.exitParkRide();
    if (this.sittingBench) this.standUpFromBench();
    if (this.ridingDriverUid) this.exitPassengerRide();

    const destX = targetX + 3.2;
    const destZ = targetZ + 3.2;
    const destY =
      this.worldMode === 'personal_city'
        ? this.personalCity.getGroundHeight(destX, destZ)
        : this.world.getGroundHeight(destX, destZ);

    if (this.activeVehicle) {
      this.activeVehicle.speed = 0;
      this.activeVehicle.group.position.set(destX, destY, destZ);
    }
    this.playerPos.set(destX, destY, destZ);
    this.playerVelY = 0;
    this.isGrounded = true;
    this.playerRig.root.position.copy(this.playerPos);
    if (this.worldMode === 'adventure_city') {
      this.world.chunkManager.update(destX, destZ, true);
      this.syncChunkParkedVehicles(true);
    }
    soundSystem.playBikeBell();
    this.showNotification(
      targetName
        ? `Berpindah ke dekat ${targetName}!`
        : 'Berpindah ke dekat teman!'
    );
    this.emitHUD();
  }

  public navigateToDarkValleyTunnel() {
    if (this.worldMode === 'personal_city') {
      // Teleport safely near the Personal City return tunnel entrance
      const tx = 0;
      const tz = -102;
      const ty = this.personalCity.getGroundHeight(tx, tz);
      if (this.activeVehicle) {
        this.activeVehicle.speed = 0;
        this.activeVehicle.group.position.set(tx, ty, tz);
        this.activeVehicle.group.rotation.y = Math.PI;
      }
      this.playerPos.set(tx, ty, tz);
      this.playerYaw = Math.PI;
      this.camYaw = Math.PI;
      this.playerRig.root.position.copy(this.playerPos);
      this.playerRig.root.rotation.y = this.playerYaw;
      this.hudState.activeModal = 'none';
      this.showNotification('Tiba di depan Terowongan Lembah! Maju lurus ke dalam terowongan untuk memilih tujuan.');
      this.emitHUD();
      return;
    }
    const tx = -98;
    const tz = 72;
    const ty = this.world.getGroundHeight(tx, tz);
    if (this.activeVehicle) {
      this.activeVehicle.speed = 0;
      this.activeVehicle.group.position.set(tx, ty, tz);
      this.activeVehicle.group.rotation.y = -Math.PI / 2;
    }
    this.playerPos.set(tx, ty, tz);
    this.playerYaw = -Math.PI / 2;
    this.camYaw = -Math.PI / 2;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.hudState.activeModal = 'none';
    this.completeTutorialStep('valley_tunnel');
    this.showNotification('Tiba di depan Terowongan Lembah Gelap! Masuk ke terowongan untuk memilih Kota Pribadi.');
    this.emitHUD();
  }

  private checkDarkValleyTunnelTrigger(dt: number) {
    if (this.portalTriggerCooldown > 0) {
      this.portalTriggerCooldown = Math.max(0, this.portalTriggerCooldown - dt);
      return;
    }
    if (this.hudState.activeModal === 'tunnel_portal') return;
    const actor = this.activeVehicle ? this.activeVehicle.group.position : this.playerPos;

    if (this.worldMode === 'adventure_city') {
      if (
        actor.x >= ADVENTURE_TUNNEL_TRIGGER.minX &&
        actor.x < ADVENTURE_TUNNEL_TRIGGER.maxX &&
        actor.y < ADVENTURE_TUNNEL_TRIGGER.maxY &&
        Math.abs(actor.z - ADVENTURE_TUNNEL_TRIGGER.centerZ) < ADVENTURE_TUNNEL_TRIGGER.halfWidth
      ) {
        this.openTunnelPortalModal();
      }
    } else if (this.worldMode === 'personal_city') {
      if (
        actor.z >= PERSONAL_CITY_TUNNEL_TRIGGER.minZ &&
        actor.z < PERSONAL_CITY_TUNNEL_TRIGGER.maxZ &&
        Math.abs(actor.x) < PERSONAL_CITY_TUNNEL_TRIGGER.halfWidth
      ) {
        this.openTunnelPortalModal();
      }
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

    const isMobile = window.innerWidth < 900 || navigator.maxTouchPoints > 0;
    this.isMobileDevice = isMobile;

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl && !isMobile,
        powerPreference: 'high-performance',
      });
    } catch {
      this.hudState.webglError =
        'WebGL tidak tersedia pada perangkat atau browser ini. Pastikan akselerasi perangkat keras (Hardware Acceleration) aktif.';
      this.emitHUD();
      return;
    }

    const maxDpr = this.isSoftwareGl
      ? 1
      : this.saveData.settings.graphicsQuality === 'low'
      ? isMobile
        ? 0.78
        : 1
      : isMobile
      ? 1.05
      : 1.5;

    this.currentPixelRatio = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.shadowUpdateInterval = isMobile ? 3 : 2;

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.saveData.settings.graphicsQuality !== 'low';
    this.renderer.shadowMap.type = isMobile ? THREE.BasicShadowMap : THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    this.baseFogDensity = isMobile ? 0.0054 : 0.0044;
    this.scene = new THREE.Scene();
    this.scene.background = _skyColor;
    this.scene.fog = new THREE.FogExp2(0x7dd3fc, this.baseFogDensity);

    this.camera = new THREE.PerspectiveCamera(
      62,
      (this.container.clientWidth || window.innerWidth) / (this.container.clientHeight || window.innerHeight),
      0.06,
      isMobile ? 185 : 275
    );

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3f6212, 0.75);
    this.scene.add(this.hemiLight);

    const initQuality = this.saveData.settings.graphicsQuality;
    const shadowRes = initQuality === 'low' || isMobile ? 512 : initQuality === 'medium' ? 768 : 1024;
    const shadowSpan = isMobile ? 48 : 76;
    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    this.sunLight.position.set(65, 95, 45);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.camera.left = -shadowSpan;
    this.sunLight.shadow.camera.right = shadowSpan;
    this.sunLight.shadow.camera.top = shadowSpan;
    this.sunLight.shadow.camera.bottom = -shadowSpan;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = isMobile ? 165 : 210;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Reusable non-shadow-casting active vehicle headlight cone for immersive night driving
    this.playerHeadlightSpot = new THREE.SpotLight(0xfffbeb, 0, 44, Math.PI / 5.0, 0.55, 1.3);
    this.playerHeadlightSpot.castShadow = false;
    this.playerHeadlightTarget = new THREE.Object3D();
    this.playerHeadlightSpot.target = this.playerHeadlightTarget;
    this.scene.add(this.playerHeadlightSpot);
    this.scene.add(this.playerHeadlightTarget);

    // Reusable warm overhead interior lamp PointLight when inside buildings, houses, shelters, or stations at night
    this.interiorWarmLight = new THREE.PointLight(0xffe6ba, 0, 26, 1.35);
    this.interiorWarmLight.castShadow = false;
    this.scene.add(this.interiorWarmLight);

    // Reusable festive landmark PointLight for colorful Amusement Park / golden Grand Bridge night glow
    this.amusementNightLight = new THREE.PointLight(0xff66cc, 0, 64, 1.15);
    this.amusementNightLight.castShadow = false;
    this.scene.add(this.amusementNightLight);

    this.adventureRoot.name = 'AdventureCityRoot';
    this.scene.add(this.adventureRoot);

    this.personalCity = buildPersonalCityValley();
    this.personalCityRoot = this.personalCity.group;
    this.personalCityRoot.visible = false;
    this.scene.add(this.personalCityRoot);

    this.world = buildOpenWorld(
      this.adventureRoot,
      this.playerPos.x,
      this.playerPos.z,
      this.saveData.settings.graphicsQuality
    );
    this.playerPos.y = this.world.getGroundHeight(this.playerPos.x, this.playerPos.z, this.playerPos.y + 0.5);
    this.lastSavedPosTrack.copy(this.playerPos);
    this.guestOriginPos.copy(this.playerPos);

    this.playerRig = buildWorldPlayerRig(this.saveData.characterConfig, true);
    this.hudState.characterTriangles = this.playerRig.triangleCount;
    this.hudState.characterMaterials = this.playerRig.materialCount;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.scene.add(this.playerRig.root);
    this.scene.add(this.playerRig.bobber);

    this.fishingVisuals = new FishingVisualRig();
    this.scene.add(this.fishingVisuals.group);

    this.cockpitSystem = new FirstPersonCockpitSystem();
    this.scene.add(this.cockpitSystem.root);

    // Hydrate user-uploaded custom GLB heads & hairs from IndexedDB and refresh world rig when ready
    this.unsubCustomHeads = subscribeCustomHeads(() => {
      if (!this.disposed && this.saveData.characterConfig.headModel === 'custom_glb') {
        this.rebuildPlayerRig();
      }
    });
    this.unsubCustomHairs = subscribeCustomHairs(() => {
      if (!this.disposed && this.saveData.characterConfig.hair.assetId === 'hair_custom_glb') {
        this.rebuildPlayerRig();
      }
    });
    void hydrateAllCustomHeadsFromDb();
    void hydrateAllCustomHairsFromDb();

    this.spawnPlayableVehicles();
    this.spawnCitySimulation();
    this.syncChunkParkedVehicles(true);
    this.initWeatherSystem(isMobile);
    this.initSakuraPetals(isMobile);
    this.applyGraphicsQuality(this.saveData.settings.graphicsQuality);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHUD();
    this.startLoop();
  }

  private spawnPlayableVehicles() {
    const initialSpawns: { type: VehicleType; x: number; z: number; rot: number; color?: number; isOuter?: boolean }[] = [
      // Core City 4-Wheeled Cars & Box Truck (parked cleanly on green grass lawns beside white sidewalks)
      { type: 'sedan', x: -20, z: 9.0, rot: Math.PI / 2, color: 0x2563eb },
      { type: 'terios', x: -29, z: 9.2, rot: Math.PI / 2, color: 0xf8fafc },
      { type: 'sport', x: 22, z: 49.0, rot: Math.PI / 2, color: 0xef4444 },
      { type: 'suv', x: 49.4, z: 16, rot: Math.PI, color: 0x10b981 },
      { type: 'pickup', x: -82, z: -9.2, rot: -Math.PI / 2, color: 0xf59e0b },
      { type: 'colt_pickup', x: -24, z: -9.2, rot: -Math.PI / 2, color: 0x0284c7 },
      { type: 'sedan_cabrio', x: 28, z: 9.2, rot: Math.PI / 2, color: 0xe11d48 },
      { type: 'jeep_open', x: 36, z: 9.2, rot: Math.PI / 2, color: 0x15803d },
      { type: 'boxtruck', x: 21, z: -9.2, rot: -Math.PI / 2, color: 0xeab308 },
      { type: 'citybus', x: 82, z: -49.6, rot: -Math.PI / 2, color: 0xdc2626 },
      { type: 'bus', x: 68, z: -49.6, rot: -Math.PI / 2, color: 0x0ea5e9 },
      { type: 'bus', x: 47.3, z: 92.0, rot: 0, color: 0x0284c7 },
      { type: 'bus', x: 0, z: -338.6, rot: Math.PI / 2, color: 0x0ea5e9 },
      { type: 'bus', x: 320, z: -38.6, rot: Math.PI / 2, color: 0x0284c7 },

      // Core City Parked Motorbikes, Motor Roda 3, Scooters & Bicycles (all on green lawn edges beside white sidewalks)
      { type: 'motor_roda3', x: -10.5, z: -9.2, rot: -Math.PI / 2, color: 0x16a34a },
      { type: 'cub', x: -13.5, z: 9.2, rot: Math.PI / 2, color: 0x0e7490 },
      { type: 'motorbike', x: 8.8, z: 15, rot: 0, color: 0x06b6d4 },
      { type: 'scooter', x: -31.8, z: -10.5, rot: 0.4, color: 0xeab308 },
      { type: 'street_naked', x: 9.2, z: 24, rot: 0, color: 0xdc2626 },
      { type: 'motorsport', x: -9.2, z: -22, rot: Math.PI, color: 0x22c55e },
      { type: 'motorbike', x: 18, z: 95.8, rot: -Math.PI / 2, color: 0xdc2626 },
      { type: 'scooter', x: 50.2, z: 51.5, rot: 0, color: 0xec4899 },
      { type: 'bicycle', x: -9.2, z: 22, rot: 0, color: 0x22c55e },
      { type: 'bicycle', x: -16, z: 96.0, rot: Math.PI / 2, color: 0x38bdf8 },
      { type: 'bicycle', x: -49.5, z: 24, rot: 0, color: 0xf43f5e },
      { type: 'bicycle', x: 9.0, z: -58, rot: 0, color: 0xfacc15 },
      // Free Bicycles parked by Taman Bunga Sakura walking/cycling loop path
      { type: 'bicycle', x: 163.5, z: 134, rot: 0, color: 0xf472b6 },
      { type: 'bicycle', x: 163.5, z: 196, rot: Math.PI / 2, color: 0x22c55e },

      // Parked Cars & Motorbikes at Satellite City Stations
      { type: 'terios', x: 318, z: -226, rot: Math.PI / 2, color: 0xf8fafc },
      { type: 'colt_pickup', x: 326, z: -226, rot: Math.PI / 2, color: 0x0284c7 },
      { type: 'sedan_cabrio', x: 312, z: -226, rot: Math.PI / 2, color: 0xe11d48 },
      { type: 'street_naked', x: 322, z: -252, rot: 0, color: 0xdc2626 },
      { type: 'suv', x: 14, z: -535, rot: 0, color: 0x22c55e },
      { type: 'jeep_open', x: 22, z: -535, rot: 0, color: 0x15803d },
      { type: 'motor_roda3', x: -18, z: -536, rot: Math.PI / 2, color: 0x16a34a },
      { type: 'cub', x: -12, z: -536, rot: Math.PI / 2, color: 0x0e7490 },
      { type: 'pickup', x: -318, z: -226, rot: -Math.PI / 2, color: 0xeab308 },
      { type: 'colt_pickup', x: -326, z: -226, rot: -Math.PI / 2, color: 0x0284c7 },
      { type: 'motorsport', x: -322, z: -252, rot: 0.4, color: 0x22c55e },

      // Dynamic Outer Parked Vehicles that stream around the player in infinite districts & Metropolis
      { type: 'terios', x: -220, z: -12, rot: 0, color: 0xf8fafc, isOuter: true },
      { type: 'colt_pickup', x: -206, z: -12, rot: 0, color: 0x0284c7, isOuter: true },
      { type: 'sedan_cabrio', x: 198, z: -102, rot: Math.PI / 2, color: 0xe11d48, isOuter: true },
      { type: 'jeep_open', x: -210, z: 12, rot: Math.PI / 2, color: 0x15803d, isOuter: true },
      { type: 'cub', x: 190, z: -100, rot: 0.3, color: 0x0e7490, isOuter: true },
      { type: 'scooter', x: 10, z: -210, rot: Math.PI, color: 0xeab308, isOuter: true },
      { type: 'bicycle', x: -185, z: 10, rot: Math.PI / 2, color: 0x22c55e, isOuter: true },
      { type: 'bicycle', x: 182, z: -96, rot: 0, color: 0x06b6d4, isOuter: true },
      { type: 'suv', x: -195, z: 12, rot: Math.PI / 2, color: 0x10b981, isOuter: true },
      { type: 'motorsport', x: 245, z: -185, rot: -0.4, color: 0x22c55e, isOuter: true },
      { type: 'street_naked', x: -245, z: -195, rot: 0, color: 0xdc2626, isOuter: true },
      { type: 'boxtruck', x: 215, z: -105, rot: Math.PI / 2, color: 0xeab308, isOuter: true },

      // Grand Lake (Danau Raya), Eastern Blue Lake & River JetSkis & Fishing Boats — parked right at the water's edge!
      { type: 'jetski', x: 29.5, z: 127.8, rot: Math.PI, color: 0x06b6d4 },
      { type: 'boat', x: 42.5, z: 128.0, rot: Math.PI, color: 0x0ea5e9 },
      { type: 'jetski', x: -29.5, z: 127.8, rot: Math.PI, color: 0xf97316 },
      { type: 'boat', x: -42.5, z: 128.0, rot: Math.PI, color: 0xef4444 },
      { type: 'jetski', x: 34.0, z: 342.4, rot: 0, color: 0x22c55e },
      { type: 'boat', x: 22.0, z: 342.2, rot: 0, color: 0xf59e0b },
      { type: 'boat', x: 76.5, z: 16.2, rot: 0, color: 0x3b82f6 },
      { type: 'jetski', x: 77.5, z: 27.8, rot: Math.PI, color: 0x14b8a6 },
      // Dedicated Inter-City River ("Sungai Lintas Kota") Boats & JetSki
      { type: 'boat', x: 138.0, z: -26.0, rot: 0, color: 0x10b981 },
      { type: 'jetski', x: 141.5, z: -32.0, rot: Math.PI, color: 0x22d3ee },
      { type: 'boat', x: 255.0, z: 22.0, rot: Math.PI / 2, color: 0x0ea5e9 },

      // VIP Crimson Helicopter parked dead-center on Compact Helipad Kota Utama (-86, 62)
      { type: 'helicopter', x: -86, z: 62, rot: Math.PI / 2, color: 0xb91c1c },

      // Free Skateboards parked at Arena Skateboard & Half-Pipe Plaza (21.5, 72.0) — ready to ride on streets or ramp!
      { type: 'skateboard', x: 26.8, z: 74.6, rot: -Math.PI * 0.5, color: 0xf97316 },
      { type: 'skateboard', x: 24.4, z: 76.0, rot: -Math.PI * 0.42, color: 0x06b6d4 },
    ];

    initialSpawns.forEach((sp, i) => {
      const v = createVehicleMesh(sp.type, sp.color, String(i), { hasNpcRider: false });
      let px = sp.x;
      let pz = sp.z;
      const isWaterCraft = sp.type === 'jetski' || sp.type === 'boat';
      const isBusBayStop = sp.type === 'bus' || sp.type === 'citybus';
      const isHelipadCraft = sp.type === 'helicopter';
      const isSkateSpawn = sp.type === 'skateboard';
      const checkRad = Math.max(v.halfWidth, v.halfLength * 0.72) + 0.45;
      if (!isWaterCraft && !isBusBayStop && !isHelipadCraft && !isSkateSpawn) {
        const clearSpot = this.findClearParkedSpot(px, pz, sp.rot, checkRad, v, true);
        if (clearSpot) {
          px = clearSpot.x;
          pz = clearSpot.z;
        }
      }
      const spawnWaterInfo = isWaterCraft ? getWaterSurfaceAndDepth(px, pz) : null;
      const y = isWaterCraft
        ? spawnWaterInfo?.inWater
          ? spawnWaterInfo.waterSurfaceY + 0.04
          : 0.04
        : this.world.getGroundHeight(px, pz);
      v.group.position.set(px, y, pz);
      v.group.rotation.y = sp.rot;
      v.homeOrigin = { x: px, y, z: pz, rot: sp.rot };
      this.adventureRoot.add(v.group);
      this.vehicles.push(v);
      this.parkedAmbientMeta.set(v, {
        popRank: isHelipadCraft || isSkateSpawn || isWaterCraft ? 0 : (i * 0.61803398875) % 1,
        isOuter: Boolean(sp.isOuter),
      });
      if (sp.isOuter) {
        this.dynamicParkedVehicles.push(v);
      }
    });
  }

  /**
   * Returns true if (x, z) lies on road asphalt or the white sidewalk curb in Core City or procedural outer roads.
   * Used so automatically parked vehicles always rest cleanly on the green grass beside the white sidewalk!
   */
  private isPointOnRoadOrSidewalk(x: number, z: number, pad = 0.75): boolean {
    const coreHalf = 7.35 + pad; // Core road width 12 (half 6.0) + 1.3m white sidewalk = 7.3m
    // Core City Grid & Ring Roads ([-105..105])
    if (x >= -114 - pad && x <= 114 + pad && z >= -114 - pad && z <= 114 + pad) {
      const nsRoads = [-105, -40, 0, 40, 105];
      for (let i = 0; i < nsRoads.length; i++) {
        if (Math.abs(x - nsRoads[i]) < coreHalf) return true;
      }
      const ewRoads = [-105, -40, 0, 40, 105];
      for (let i = 0; i < ewRoads.length; i++) {
        if (Math.abs(z - ewRoads[i]) < coreHalf) return true;
      }
    }
    // Core West Tunnel, East River Bridge, North Tunnel, and Grand Suspension Bridge
    if (Math.abs(z) < coreHalf && x >= -164 && x <= 168) return true;
    if (Math.abs(x) < coreHalf && z >= -164 && z <= -105) return true;
    if (Math.abs(x) < 7.6 + pad && z >= 104 && z <= 368) return true;

    // Procedural Infinite Road Network (asphalt half 5.7m, white shoulder/sidewalk half 6.9m, lamps at 6.85m)
    const { roadDist } = getProceduralRoadAndLakeMask(x, z);
    if (roadDist < 7.25 + pad) return true;

    return false;
  }

  private findClearParkedSpot(
    baseX: number,
    baseZ: number,
    yaw: number,
    checkRad: number,
    excludeVehicle?: VehicleInstance,
    requireGreenLawn = true
  ): { x: number; z: number } | null {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const minVehClear = Math.max(3.6, checkRad * 2.25);
    const lawnPad = Math.max(0.65, checkRad * 0.72);
    // Prioritize original spot if already on green lawn, then step outward onto the green lawn beside white sidewalks,
    // and also try shifts along the road to clear intersections, poles, trees, or storefronts.
    const candidates: [number, number][] = [
      [0, 0],
      [0, 2.2],
      [0, -2.2],
      [0, 4.2],
      [0, -4.2],
      [3.5, 0],
      [-3.5, 0],
      [3.5, 2.5],
      [-3.5, 2.5],
      [3.5, -2.5],
      [-3.5, -2.5],
      [0, 6.8],
      [0, -6.8],
      [7.0, 2.5],
      [-7.0, 2.5],
      [7.0, -2.5],
      [-7.0, -2.5],
      [0, 9.5],
      [0, -9.5],
      [10.5, 3.0],
      [-10.5, 3.0],
      [10.5, -3.0],
      [-10.5, -3.0],
      [8.5, 8.5],
      [-8.5, 8.5],
      [8.5, -8.5],
      [-8.5, -8.5],
      [11.5, 11.5],
      [-11.5, 11.5],
      [11.5, -11.5],
      [-11.5, -11.5],
      [14.0, 0],
      [-14.0, 0],
    ];
    for (const [along, side] of candidates) {
      const tx = baseX + fx * along + rx * side;
      const tz = baseZ + fz * along + rz * side;
      if (
        !getWaterSurfaceAndDepth(tx, tz).inWater &&
        !isNearUndergroundStationEntrance(tx, tz, 22) &&
        !this.isSpotBlockingDoorOrElevator(tx, tz, checkRad) &&
        (!requireGreenLawn || !this.isPointOnRoadOrSidewalk(tx, tz, lawnPad)) &&
        !this.checkCollision(tx, tz, checkRad) &&
        this.isVehicleSpotClear(tx, tz, minVehClear, excludeVehicle)
      ) {
        return { x: tx, z: tz };
      }
    }
    return null;
  }

  private isSpotBlockingDoorOrElevator(x: number, z: number, pad = 0.5): boolean {
    const interiors = this.world.getAllActiveInteriors();
    for (let i = 0; i < interiors.length; i++) {
      const room = interiors[i];
      if ((room.floorY ?? 0) > 1.5 || room.ceilingY < 0.2) continue;
      if (
        x > room.minX - pad - 0.6 &&
        x < room.maxX + pad + 0.6 &&
        z > room.minZ - pad - 0.6 &&
        z < room.maxZ + pad + 0.6
      ) {
        return true;
      }
    }
    const elevs = this.world.getAllActiveElevators();
    const clearR = 3.2 + pad;
    const clearRSq = clearR * clearR;
    for (let i = 0; i < elevs.length; i++) {
      const ev = elevs[i];
      const dxL = x - ev.x;
      const dzL = z - ev.z;
      if (dxL * dxL + dzL * dzL < clearRSq) return true;
      if (ev.entranceX !== undefined && ev.entranceZ !== undefined) {
        const dxE = x - ev.entranceX;
        const dzE = z - ev.entranceZ;
        if (dxE * dxE + dzE * dzE < clearRSq) return true;
      }
    }
    return false;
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
      { x: -82, z: -17, axis: 'x', min: -85, max: -79, speed: 1.1 },
      // Satellite Station Pedestrians
      { x: 326, z: -240, axis: 'z', min: -248, max: -232, speed: 1.3 },
      { x: 0, z: -546, axis: 'x', min: -8, max: 8, speed: 1.3 },
      { x: -326, z: -240, axis: 'z', min: -248, max: -232, speed: 1.3 },
    ];

    corePedRoutes.forEach((route, idx) => {
      const rig = createBlockyCharacter(shirtPalette[idx % shirtPalette.length], 0x334155, 0xfde68a, false);
      rig.root.position.set(route.x, this.world.getGroundHeight(route.x, route.z), route.z);
      this.adventureRoot.add(rig.root);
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
        popRank: (idx * 0.61803398875) % 1,
      });
    });

    // Dynamic Infinite-World Pedestrians: 20 strictly inside outer cities/villages + only 2 rare rural roadside walkers
    const pantsPalette = [0x1e293b, 0x334155, 0x1d4ed8, 0x475569, 0x3f3f46, 0x78350f];
    const skinPalette = [0xfde68a, 0xfed7aa, 0xfdba74, 0xe7c39f, 0xd4a373];
    const outerPedCenters: [number, number][] = [
      [-320, 0],
      [0, -320],
      [320, 0],
      [320, -320],
      [-320, -320],
    ];
    for (let i = 0; i < 22; i++) {
      const urbanOnly = i >= 2;
      const rig = createBlockyCharacter(
        shirtPalette[(i + 3) % shirtPalette.length],
        pantsPalette[i % pantsPalette.length],
        skinPalette[i % skinPalette.length],
        false
      );
      const hub = outerPedCenters[i % outerPedCenters.length];
      const pt = sampleNearbyRoadPoint(hub[0], hub[1], 10, 120, i * 17 + 3, urbanOnly);
      const sideSign = i % 2 === 0 ? 1 : -1;
      const dirX = pt ? Math.sin(pt.yaw) : 0;
      const dirZ = pt ? Math.cos(pt.yaw) : 1;
      const startX = pt ? pt.x + Math.cos(pt.yaw) * 6.2 * sideSign : hub[0];
      const startZ = pt ? pt.z - Math.sin(pt.yaw) * 6.2 * sideSign : hub[1];
      const isDry = pt ? !getWaterSurfaceAndDepth(startX, startZ).inWater : false;
      const active = Boolean(pt && isDry);
      rig.root.position.set(startX, this.world.getGroundHeight(startX, startZ), startZ);
      rig.root.visible = active;
      this.adventureRoot.add(rig.root);
      this.pedestrians.push({
        rig,
        x: startX,
        z: startZ,
        dir: i % 2 === 0 ? 1 : -1,
        axis: Math.abs(dirX) > Math.abs(dirZ) ? 'x' : 'z',
        minBound: -16,
        maxBound: 16,
        speed: 1.9 + (i % 4) * 0.28,
        walkPhase: i * 0.9,
        popRank: ((i + 15) * 0.61803398875) % 1,
        isDynamicOuter: true,
        urbanOnly,
        active,
        relocateCooldown: (i % 6) * 0.18,
        anchorX: startX,
        anchorZ: startZ,
        dirX,
        dirZ,
        patrolOffset: 0,
        patrolSpan: 15,
      });
    }

    // Core City Closed-Loop Traffic Cars (strictly right-hand lanes on dry paved streets — zero boardwalk teleports!)
    const coreCarLoops: {
      type: VehicleType;
      color: number;
      speed: number;
      startX: number;
      startZ: number;
      startIdx: number;
      waypoints: [number, number][];
    }[] = [
      {
        type: 'sedan',
        color: 0x64748b,
        speed: 10.2,
        startX: -3,
        startZ: 25,
        startIdx: 3,
        waypoints: [[-102, 102], [-102, -37], [-3, -37], [-3, 102]],
      },
      {
        type: 'terios',
        color: 0xf8fafc,
        speed: 10.4,
        startX: 3,
        startZ: 35,
        startIdx: 3,
        waypoints: [[-43, -108], [-43, 107], [3, 107], [3, -108]],
      },
      {
        type: 'pickup',
        color: 0xd97706,
        speed: 10.0,
        startX: -37,
        startZ: -15,
        startIdx: 3,
        waypoints: [[-108, -108], [-108, 43], [-37, 43], [-37, -108]],
      },
      {
        type: 'boxtruck',
        color: 0xeab308,
        speed: 9.0,
        startX: 37,
        startZ: -45,
        startIdx: 3,
        waypoints: [[3, 37], [3, -102], [37, -102], [37, 37]],
      },
      {
        type: 'citybus',
        color: 0xdc2626,
        speed: 9.2,
        startX: -62,
        startZ: 3,
        startIdx: 2,
        waypoints: [[-108, -43], [-108, 3], [43, 3], [43, -43]],
      },
      {
        type: 'colt_pickup',
        color: 0x0284c7,
        speed: 10.0,
        startX: 43,
        startZ: 18,
        startIdx: 1,
        waypoints: [[43, 102], [102, 102], [102, 3], [43, 3]],
      },
      {
        type: 'sedan_cabrio',
        color: 0xe11d48,
        speed: 11.2,
        startX: -43,
        startZ: 74,
        startIdx: 2,
        waypoints: [[-102, 43], [-102, 102], [-3, 102], [-3, 43]],
      },
      {
        type: 'jeep_open',
        color: 0x15803d,
        speed: 10.5,
        startX: 37,
        startZ: 68,
        startIdx: 0,
        waypoints: [[37, 102], [-37, 102], [-37, 37], [37, 37]],
      },
      {
        type: 'suv',
        color: 0x0f766e,
        speed: 10.6,
        startX: -3,
        startZ: -64,
        startIdx: 0,
        waypoints: [[-3, -102], [102, -102], [102, -43], [-3, -43]],
      },
      {
        type: 'sport',
        color: 0xef4444,
        speed: 11.8,
        startX: -102,
        startZ: 15,
        startIdx: 1,
        waypoints: [[-102, -37], [-102, 102], [3, 102], [3, -37]],
      },
      // Occasional Emergency Patrol Vehicles cruising through the city (Polisi, Ambulan, Damkar!)
      {
        type: 'police',
        color: 0x1d4ed8,
        speed: 11.8,
        startX: -102,
        startZ: -80,
        startIdx: 1,
        waypoints: [[-102, -102], [-102, 102], [102, 102], [102, -102]],
      },
      {
        type: 'ambulance',
        color: 0xf8fafc,
        speed: 11.4,
        startX: 102,
        startZ: 45,
        startIdx: 3,
        waypoints: [[-43, -102], [-43, 102], [102, 102], [102, -102]],
      },
      {
        type: 'firetruck',
        color: 0xdc2626,
        speed: 10.6,
        startX: 43,
        startZ: -95,
        startIdx: 0,
        waypoints: [[43, 102], [-102, 102], [-102, -102], [43, -102]],
      },
    ];

    coreCarLoops.forEach((cfg, idx) => {
      const hasOpenDriver =
        cfg.type === 'colt_pickup' || cfg.type === 'sedan_cabrio' || cfg.type === 'jeep_open';
      const v = createVehicleMesh(cfg.type, cfg.color, `npc_car_${idx}`, {
        hasNpcRider: hasOpenDriver,
        npcShirtColor: shirtPalette[(idx + 2) % shirtPalette.length],
        npcHelmetColor: idx % 2 === 0 ? 0x1e293b : 0xfacc15,
      });
      v.driverDummy.visible = hasOpenDriver;
      v.hadNpcDriverDummy = hasOpenDriver;
      v.isNpcTraffic = true;
      const targetWp = cfg.waypoints[cfg.startIdx];
      const yaw = Math.atan2(targetWp[0] - cfg.startX, targetWp[1] - cfg.startZ);
      v.group.position.set(cfg.startX, this.world.getGroundHeight(cfg.startX, cfg.startZ), cfg.startZ);
      v.group.rotation.y = yaw;
      this.adventureRoot.add(v.group);
      this.vehicles.push(v);
      this.npcCars.push({
        vehicle: v,
        laneXOrZ: cfg.startX,
        axis: 'z',
        dir: 1,
        speed: cfg.speed,
        minPos: -108,
        maxPos: 108,
        resumeCooldown: 0,
        popRank: (idx * 0.61803398875) % 1,
        loopWaypoints: cfg.waypoints,
        loopIdx: cfg.startIdx,
      });
    });

    // Core City NPC Riding Motorbikes, Scooters & Bicycles (Bonceng-capable closed-loop circuits!)
    const coreBikeLoops: {
      type: 'motorbike' | 'cub' | 'street_naked' | 'motorsport' | 'scooter' | 'bicycle';
      color: number;
      shirt: number;
      helmet: number;
      speed: number;
      startX: number;
      startZ: number;
      startIdx: number;
      waypoints: [number, number][];
    }[] = [
      {
        type: 'street_naked',
        color: 0xdc2626,
        shirt: 0x10b981,
        helmet: 0xf8fafc,
        speed: 10.4,
        startX: -43,
        startZ: -10,
        startIdx: 1,
        waypoints: [[-43, -43], [-43, 43], [43, 43], [43, -43]],
      },
      {
        type: 'scooter',
        color: 0xeab308,
        shirt: 0x2563eb,
        helmet: 0x0f172a,
        speed: 9.2,
        startX: 18,
        startZ: -3,
        startIdx: 0,
        waypoints: [[-37, -3], [-37, -37], [37, -37], [37, -3]],
      },
      {
        type: 'motorsport',
        color: 0x22c55e,
        shirt: 0x1e293b,
        helmet: 0xf8fafc,
        speed: 11.4,
        startX: 37,
        startZ: 72,
        startIdx: 3,
        waypoints: [[-37, 102], [-37, 43], [37, 43], [37, 102]],
      },
      {
        type: 'cub',
        color: 0x0e7490,
        shirt: 0x6366f1,
        helmet: 0xe2e8f0,
        speed: 8.8,
        startX: 43,
        startZ: -25,
        startIdx: 3,
        waypoints: [[-108, -108], [-108, 107], [43, 107], [43, -108]],
      },
      {
        type: 'motorbike',
        color: 0xf97316,
        shirt: 0x0ea5e9,
        helmet: 0x1e293b,
        speed: 10.8,
        startX: 3,
        startZ: -22,
        startIdx: 0,
        waypoints: [[3, -43], [-43, -43], [-43, 3], [3, 3]],
      },
      {
        type: 'cub',
        color: 0x0284c7,
        shirt: 0xf43f5e,
        helmet: 0xf8fafc,
        speed: 8.9,
        startX: -12,
        startZ: 37,
        startIdx: 1,
        waypoints: [[-37, 37], [37, 37], [37, -3], [-37, -3]],
      },
      {
        type: 'scooter',
        color: 0xec4899,
        shirt: 0xfacc15,
        helmet: 0xf8fafc,
        speed: 9.0,
        startX: -3,
        startZ: 58,
        startIdx: 2,
        waypoints: [[-43, 43], [-43, 107], [-3, 107], [-3, 43]],
      },
      // Curb-hugging bicycle lanes (±5.15m right beside sidewalks) so cars & motorbikes pass without traffic jams
      {
        type: 'bicycle',
        color: 0x22c55e,
        shirt: 0x3b82f6,
        helmet: 0xfacc15,
        speed: 6.8,
        startX: -5.15,
        startZ: -12,
        startIdx: 0,
        waypoints: [[-5.15, 45.15], [45.15, 45.15], [45.15, -45.15], [-5.15, -45.15]],
      },
      {
        type: 'bicycle',
        color: 0xf43f5e,
        shirt: 0x14b8a6,
        helmet: 0xf8fafc,
        speed: 6.5,
        startX: 5.15,
        startZ: -18,
        startIdx: 2,
        waypoints: [[-45.15, 5.15], [5.15, 5.15], [5.15, -45.15], [-45.15, -45.15]],
      },
      {
        type: 'bicycle',
        color: 0x06b6d4,
        shirt: 0xf97316,
        helmet: 0x0f172a,
        speed: 7.0,
        startX: -14,
        startZ: 99.85,
        startIdx: 0,
        waypoints: [[-34.85, 99.85], [-34.85, 45.15], [34.85, 45.15], [34.85, 99.85]],
      },
      {
        type: 'bicycle',
        color: 0xeab308,
        shirt: 0x8b5cf6,
        helmet: 0xef4444,
        speed: 6.6,
        startX: -34.85,
        startZ: -64,
        startIdx: 1,
        waypoints: [[-34.85, -45.15], [-34.85, -99.85], [34.85, -99.85], [34.85, -45.15]],
      },
    ];

    coreBikeLoops.forEach((cfg, idx) => {
      const v = createVehicleMesh(cfg.type, cfg.color, `npc_bike_${idx}`, {
        hasNpcRider: true,
        npcShirtColor: cfg.shirt,
        npcHelmetColor: cfg.helmet,
      });
      v.isNpcTraffic = true;
      v.driverDummy.visible = true;
      v.hadNpcDriverDummy = true;
      v.passengerDummy.visible = false;
      const targetWp = cfg.waypoints[cfg.startIdx];
      const yaw = Math.atan2(targetWp[0] - cfg.startX, targetWp[1] - cfg.startZ);
      v.group.position.set(cfg.startX, this.world.getGroundHeight(cfg.startX, cfg.startZ), cfg.startZ);
      v.group.rotation.y = yaw;
      this.adventureRoot.add(v.group);
      this.vehicles.push(v);
      this.npcCars.push({
        vehicle: v,
        laneXOrZ: cfg.startX,
        axis: 'z',
        dir: 1,
        speed: cfg.speed,
        minPos: -108,
        maxPos: 108,
        resumeCooldown: 0,
        popRank: ((idx + 8) * 0.61803398875) % 1,
        loopWaypoints: cfg.waypoints,
        loopIdx: cfg.startIdx,
      });
    });

    // Dynamic Infinite-World Traffic Pool (modern tall SUVs, open-bed pickups, cabrios, open jeeps, buses & bikes!)
    const outerTypes: VehicleType[] = [
      'cub', 'bicycle', 'terios', 'colt_pickup', 'street_naked', 'sedan_cabrio',
      'suv', 'police', 'scooter', 'jeep_open', 'pickup', 'motorsport',
      'sedan', 'boxtruck', 'ambulance', 'bicycle', 'citybus', 'motorbike',
      'colt_pickup', 'sport', 'cub', 'sedan_cabrio', 'street_naked', 'motorsport',
    ];
    // Extra dense downtown Metropolis rush-hour vehicles (tall SUVs, cabrios, open pickups, sedans, buses & bikes)
    const metroRushTypes: VehicleType[] = [
      'terios', 'suv', 'sedan', 'citybus', 'sedan_cabrio', 'colt_pickup',
      'boxtruck', 'sport', 'pickup', 'jeep_open', 'motorsport', 'sedan',
      'citybus', 'cub', 'terios', 'sedan_cabrio', 'police', 'street_naked',
      'colt_pickup', 'boxtruck', 'suv', 'scooter',
    ];
    const combinedOuterTypes: { vType: VehicleType; isMetroRush: boolean }[] = [
      ...outerTypes.map((vType) => ({ vType, isMetroRush: false })),
      ...metroRushTypes.map((vType) => ({ vType, isMetroRush: true })),
    ];
    const outerColors = [0xef4444, 0x3b82f6, 0x10b981, 0xf97316, 0x8b5cf6, 0xeab308, 0x06b6d4, 0xec4899];
    const metroCarColors = [0xfacc15, 0xf8fafc, 0xcbd5e1, 0x1e293b, 0x2563eb, 0xdc2626, 0x0f766e, 0xfacc15];
    const seedRoadSegs = [
      ...getActiveRoadSegmentsNear(-320, 0),
      ...getActiveRoadSegmentsNear(0, -320),
      ...getActiveRoadSegmentsNear(320, 0),
      ...getActiveRoadSegmentsNear(320, -320),
    ];
    const metroSeedSegs = getActiveRoadSegmentsNear(0, -1280).filter((s) => {
      const mc = getMacroCellCoords(s.mx, s.mz);
      return isMetropolitanMacroCell(mc.mx, mc.mz);
    });

    combinedOuterTypes.forEach(({ vType, isMetroRush }, idx) => {
      const isBicycle = vType === 'bicycle';
      const isBike =
        vType === 'motorbike' ||
        vType === 'cub' ||
        vType === 'street_naked' ||
        vType === 'motorsport' ||
        vType === 'scooter' ||
        isBicycle;
      const hasVisibleDriver =
        isBike || vType === 'colt_pickup' || vType === 'sedan_cabrio' || vType === 'jeep_open';
      const paletteColor = isMetroRush
        ? metroCarColors[idx % metroCarColors.length]
        : outerColors[idx % outerColors.length];
      const npcColor =
        vType === 'terios'
          ? 0xf8fafc
          : vType === 'colt_pickup'
          ? 0x0284c7
          : vType === 'sedan_cabrio'
          ? 0xe11d48
          : vType === 'jeep_open'
          ? 0x15803d
          : vType === 'citybus'
          ? isMetroRush && idx % 2 === 0
            ? 0x2563eb
            : 0xdc2626
          : vType === 'boxtruck' || vType === 'scooter'
          ? 0xeab308
          : vType === 'motorsport'
          ? 0x22c55e
          : vType === 'cub'
          ? 0x0e7490
          : vType === 'street_naked'
          ? 0xdc2626
          : paletteColor;
      const v = createVehicleMesh(vType, npcColor, `dyn_npc_${idx}`, {
        hasNpcRider: hasVisibleDriver,
        npcShirtColor: shirtPalette[idx % shirtPalette.length],
        npcHelmetColor: idx % 3 === 0 ? 0xf8fafc : idx % 3 === 1 ? 0xfacc15 : 0xef4444,
      });
      v.isNpcTraffic = true;
      v.driverDummy.visible = hasVisibleDriver;
      v.hadNpcDriverDummy = hasVisibleDriver;
      v.passengerDummy.visible = false;

      let sx = isMetroRush ? 0 : -320;
      let sz = isMetroRush ? -1280 : 0;
      let yaw = 0;
      let segRef: RoadSeg | undefined;
      const forwardAlongSeg = idx % 2 === 0;
      const poolSegs = isMetroRush && metroSeedSegs.length > 0 ? metroSeedSegs : seedRoadSegs;

      for (let attempt = 0; attempt < poolSegs.length; attempt++) {
        const cand = poolSegs[(idx * 7 + attempt * 5) % Math.max(1, poolSegs.length)];
        if (!cand || cand.len < 6) continue;
        const ux = (cand.bx - cand.ax) / cand.len;
        const uz = (cand.bz - cand.az) / cand.len;
        const dirSign = forwardAlongSeg ? 1 : -1;
        const dux = ux * dirSign;
        const duz = uz * dirSign;
        const rx = -duz;
        const rz = dux;
        const candMc = getMacroCellCoords(cand.mx, cand.mz);
        const candInMetro = isMetropolitanMacroCell(candMc.mx, candMc.mz);
        const laneOff = isBicycle
          ? cand.isTunnel
            ? 3.55
            : candInMetro
            ? 3.35
            : 4.75
          : cand.isTunnel
          ? 2.25
          : candInMetro
          ? 2.15
          : 2.6;
        const cx = cand.mx + rx * laneOff;
        const cz = cand.mz + rz * laneOff;
        if (this.isVehicleSpotClear(cx, cz, isMetroRush ? 7.5 : 12, v)) {
          sx = cx;
          sz = cz;
          yaw = Math.atan2(dux, duz);
          segRef = cand;
          break;
        }
      }

      v.group.position.set(sx, this.world.getGroundHeight(sx, sz), sz);
      v.group.rotation.y = yaw;
      if (isMetroRush) v.group.visible = false;
      this.adventureRoot.add(v.group);
      this.vehicles.push(v);

      const metroOrder = Math.max(0, idx - outerTypes.length);
      this.npcCars.push({
        vehicle: v,
        laneXOrZ: sx,
        axis: 'z',
        dir: 1,
        speed: isBicycle
          ? 7.4 + (idx % 3) * 0.45
          : isBike
          ? 11.8 + (idx % 3) * 0.45
          : isMetroRush
          ? 11.5 + (idx % 4) * 0.85
          : 13.0,
        minPos: -999999,
        maxPos: 999999,
        resumeCooldown: 0,
        popRank: isMetroRush
          ? ((metroOrder * 0.61803398875) % 1) * 0.85
          : ((idx + 19) * 0.61803398875) % 1,
        isDynamicOuter: true,
        isMetroRush,
        roadYaw: yaw,
        retargetTimer: idx * 0.12,
        segAx: segRef?.ax,
        segAz: segRef?.az,
        segBx: segRef?.bx,
        segBz: segRef?.bz,
        forwardAlongSeg,
        segIsTunnel: Boolean(segRef?.isTunnel),
      });
    });

    // Occasional Friendly Cats & Dogs strolling along sidewalks, shops & Taman Wahana
    const petConfigs: {
      kind: 'cat' | 'dog';
      fur: number;
      accent: number;
      ax: number;
      az: number;
      dx: number;
      dz: number;
      span: number;
      speed: number;
    }[] = [
      { kind: 'cat', fur: 0xf97316, accent: 0xffffff, ax: 8.4, az: 78, dx: 0, dz: 1, span: 18, speed: 2.1 },
      { kind: 'dog', fur: 0xb45309, accent: 0xfef3c7, ax: -8.4, az: 74, dx: 0, dz: 1, span: 20, speed: 2.6 },
      { kind: 'cat', fur: 0x334155, accent: 0xf8fafc, ax: 48.2, az: 82, dx: 0, dz: 1, span: 16, speed: 2.0 },
      { kind: 'dog', fur: 0xfde68a, accent: 0x92400e, ax: 64, az: 98.5, dx: 1, dz: 0, span: 18, speed: 2.5 },
      { kind: 'cat', fur: 0xfef3c7, accent: 0xd97706, ax: 48.2, az: -12, dx: 0, dz: 1, span: 20, speed: 2.2 },
      { kind: 'dog', fur: 0x78350f, accent: 0xf8fafc, ax: -48.2, az: 26, dx: 0, dz: 1, span: 22, speed: 2.7 },
    ];
    petConfigs.forEach((pc, idx) => {
      const pet = createPetAnimalMesh(pc.kind, pc.fur, pc.accent);
      pet.group.position.set(pc.ax, this.world.getGroundHeight(pc.ax, pc.az), pc.az);
      this.adventureRoot.add(pet.group);
      this.petAnimals.push({
        mesh: pet,
        kind: pc.kind,
        anchorX: pc.ax,
        anchorZ: pc.az,
        dirX: pc.dx,
        dirZ: pc.dz,
        offset: (idx % 2 === 0 ? -1 : 1) * 4,
        span: pc.span,
        dir: idx % 2 === 0 ? 1 : -1,
        speed: pc.speed,
        phase: idx * 1.4,
        x: pc.ax,
        z: pc.az,
        popRank: (idx * 0.61803398875) % 1,
      });
    });

    // Soaring Sky Birds gliding smoothly overhead across the open world
    const birdColors = [0xf8fafc, 0xe2e8f0, 0x38bdf8, 0xfef08a, 0xfb923c];
    for (let b = 0; b < 10; b++) {
      const bird = createBirdMesh(birdColors[b % birdColors.length]);
      const cx = (b - 4.5) * 28;
      const cz = ((b % 3) - 1) * 45;
      const alt = 21 + (b % 5) * 3.8;
      const rx = 28 + (b % 4) * 14;
      const rz = 24 + ((b + 2) % 4) * 13;
      const angle = (b / 10) * Math.PI * 2;
      bird.group.position.set(cx + Math.cos(angle) * rx, alt, cz + Math.sin(angle) * rz);
      this.adventureRoot.add(bird.group);
      this.birds.push({
        mesh: bird,
        centerX: cx,
        centerZ: cz,
        radiusX: rx,
        radiusZ: rz,
        altitude: alt,
        angle,
        angularSpeed: (0.22 + (b % 3) * 0.07) * (b % 2 === 0 ? 1 : -1),
        flapSpeed: 6.8 + (b % 4) * 1.1,
        flapPhase: b * 0.9,
        popRank: (b * 0.61803398875) % 1,
      });
    }

    this.applyPopulationAndChunkVisibility();
  }

  private getVehicleCapsuleSpec(v: VehicleInstance): { axle: number; radius: number } {
    if (v.type === 'bus' || v.type === 'citybus') return { axle: 2.35, radius: 1.48 };
    if (v.type === 'boxtruck') return { axle: 1.65, radius: 1.45 };
    if (v.type === 'bicycle') return { axle: 0.52, radius: 0.62 };
    if (
      v.type === 'motorbike' ||
      v.type === 'cub' ||
      v.type === 'street_naked' ||
      v.type === 'motorsport' ||
      v.type === 'scooter'
    ) {
      return { axle: 0.65, radius: 0.78 };
    }
    if (v.type === 'jetski') return { axle: 0.8, radius: 0.85 };
    if (v.type === 'boat') return { axle: 1.35, radius: 1.05 };
    return { axle: 1.15, radius: 1.32 };
  }

  private vehiclesWouldOverlap(
    ax: number,
    az: number,
    aYaw: number,
    aVeh: VehicleInstance,
    bx: number,
    bz: number,
    bYaw: number,
    bVeh: VehicleInstance,
    padding = 0.25
  ): boolean {
    const quickD = Math.hypot(ax - bx, az - bz);
    if (quickD > 8.5) return false;
    const sa = this.getVehicleCapsuleSpec(aVeh);
    const sb = this.getVehicleCapsuleSpec(bVeh);
    const afx = Math.sin(aYaw);
    const afz = Math.cos(aYaw);
    const bfx = Math.sin(bYaw);
    const bfz = Math.cos(bYaw);
    const minDist = sa.radius + sb.radius + padding;

    for (const sA of [-1, 1]) {
      const px = ax + afx * sa.axle * sA;
      const pz = az + afz * sa.axle * sA;
      for (const sB of [-1, 1]) {
        const qx = bx + bfx * sb.axle * sB;
        const qz = bz + bfz * sb.axle * sB;
        if (Math.hypot(px - qx, pz - qz) < minDist) {
          return true;
        }
      }
    }
    return false;
  }

  private isVehicleSpotClear(x: number, z: number, minDist: number, ignore?: VehicleInstance): boolean {
    for (const v of this.vehicles) {
      if (v === ignore) continue;
      if (Math.hypot(v.group.position.x - x, v.group.position.z - z) < minDist) return false;
    }
    for (const nc of this.npcCars) {
      if (nc.vehicle === ignore) continue;
      if (Math.hypot(nc.vehicle.group.position.x - x, nc.vehicle.group.position.z - z) < minDist) return false;
    }
    return true;
  }

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
  }

  private onWindowBlur = () => {
    this.keys = {};
    this.setFishingPullHeld(false);
  };

  private onResize = () => {
    if (!this.renderer || !this.camera) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.studioCamera) {
      this.studioCamera.aspect = w / h;
      this.studioCamera.updateProjectionMatrix();
    }
    this.renderer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    const isTypingInput =
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);
    if (isTypingInput) {
      if (e.code === 'Escape') {
        target.blur();
        if (this.hudState.activeModal !== 'none') {
          this.toggleModal('none');
        }
      }
      return;
    }

    if (this.hudState.activeModal === 'character') {
      if (e.code === 'Escape') {
        this.toggleModal('none');
      }
      return;
    }

    this.keys[e.code] = true;

    if (e.code === 'KeyE') {
      this.triggerPrimaryInteract();
    } else if (this.hudState.interactionMenuOpen && (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3')) {
      const idx = e.code === 'Digit1' ? 0 : e.code === 'Digit2' ? 1 : 2;
      const opt = this.hudState.nearbyInteractions[idx];
      if (opt) {
        this.executeNearbyInteraction(opt.id);
      }
    } else if (e.code === 'KeyF') {
      if (this.hudState.fishingState === 'biting') {
        this.setFishingPullHeld(true);
      } else if (!e.repeat) {
        this.triggerFishingAction();
      }
    } else if (e.code === 'KeyC') {
      this.cycleCameraMode();
    } else if (e.code === 'KeyV') {
      this.toggleHideCharacter();
    } else if (e.code === 'KeyM') {
      this.toggleModal('map');
    } else if (e.code === 'KeyH') {
      this.toggleDockCollapse();
    } else if (e.code === 'Escape') {
      if (this.hudState.loginPromptOpen) {
        this.dismissGuestLoginPrompt();
      } else if (this.hudState.interactionMenuOpen) {
        this.closeInteractionMenu();
      } else if (this.hudState.activeModal !== 'none') {
        this.toggleModal('none');
      } else {
        this.togglePause();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
    if (e.code === 'KeyF') {
      this.setFishingPullHeld(false);
    }
  };

  public rotateCameraByDelta(dx: number, dy: number) {
    this.camYaw -= dx * 0.0055;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045, -0.72, 1.25);
  }

  public startGame() {
    this.hudState.started = true;
    this.hudState.paused = false;
    this.menuRenderAccum = 0.05;
    this.applyPopulationAndChunkVisibility();
    if (this.renderer?.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.emitHUD();
  }

  public togglePause() {
    if (!this.hudState.started) return;
    this.hudState.paused = !this.hudState.paused;
    if (this.hudState.paused) {
      soundSystem.stopEngine();
      soundSystem.stopHelicopterRotor();
      soundSystem.stopRainAmbience();
    }
    this.emitHUD();
  }

  private initStudioScene() {
    this.studioScene = new THREE.Scene();
    this.studioScene.background = new THREE.Color(0x0f172a);
    this.studioScene.fog = new THREE.FogExp2(0x0f172a, 0.038);
    this.studioScene.environment = this.scene.environment;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.studioCamera = new THREE.PerspectiveCamera(40, w / h, 0.1, 60);

    // 3-Point Studio Lighting Rig
    const studioHemi = new THREE.HemisphereLight(0xffffff, 0x334155, 1.25);
    this.studioScene.add(studioHemi);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.9);
    keyLight.position.set(3.6, 5.4, 4.5);
    keyLight.castShadow = !this.isSoftwareGl && this.saveData.settings.graphicsQuality !== 'low';
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -2.4;
    keyLight.shadow.camera.right = 2.4;
    keyLight.shadow.camera.top = 2.6;
    keyLight.shadow.camera.bottom = -0.6;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 16;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.studioKeyLight = keyLight;
    this.studioScene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xf1f5f9, 0.9);
    fillLight.position.set(-4.2, 2.6, 3.0);
    this.studioScene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xf8fafc, 0.72);
    rimLight.position.set(-2.2, 3.8, -4.5);
    this.studioScene.add(rimLight);

    // Sleek Character Studio Stage & Turntable Plinth (top surface flush at y=0)
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x0b1120, roughness: 0.92, metalness: 0.06 });
    this.studioFloorMat = floorMat;
    const studioFloor = new THREE.Mesh(new THREE.CircleGeometry(14, 48), floorMat);
    studioFloor.rotation.x = -Math.PI / 2;
    studioFloor.position.y = -0.042;
    studioFloor.receiveShadow = true;
    this.studioScene.add(studioFloor);

    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.36, metalness: 0.42 });
    this.studioPlinthMat = plinthMat;
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.24, 0.04, 48), plinthMat);
    plinth.position.y = -0.02;
    plinth.receiveShadow = true;
    this.studioScene.add(plinth);

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(1.06, 1.1, 48),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide })
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.002;

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.7, 48),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.002;
    this.studioScene.add(outerRing, innerRing);

    // OrbitControls: full 360° orbit, wheel/pinch zoom in & out, right-drag/2-finger/toggle pan
    this.studioControls = new OrbitControls(this.studioCamera, this.renderer.domElement);
    this.studioControls.enableDamping = !this.isSoftwareGl;
    this.studioControls.dampingFactor = 0.08;
    this.studioControls.enableRotate = true;
    this.studioControls.enableZoom = true;
    this.studioControls.enablePan = true;
    this.studioControls.screenSpacePanning = true;
    this.studioControls.minDistance = 0.95;
    this.studioControls.maxDistance = 7.2;
    this.studioControls.minPolarAngle = 0.12;
    this.studioControls.maxPolarAngle = Math.PI * 0.58;
    this.studioControls.rotateSpeed = 0.85;
    this.studioControls.zoomSpeed = 1.0;
    this.studioControls.panSpeed = 0.9;
    this.studioControls.enabled = false;

    this.rebuildStudioRig();
    this.setStudioBackground(this.studioBgMode);
    this.resetStudioView('front');
    if (!this.isSoftwareGl) {
      if (this.renderer.shadowMap.enabled) {
        this.renderer.shadowMap.needsUpdate = true;
      }
      this.renderer.compile(this.studioScene, this.studioCamera);
    }
  }

  private rebuildStudioRig() {
    // Character Studio renders its own dedicated caract2 Viewport3D; no duplicate rig needed.
  }

  private resetStudioView(preset: 'front' | 'side' | 'back' | 'reset' = 'front') {
    if (!this.studioCamera || !this.studioControls) return;
    const isNarrow = window.innerWidth < 768;
    // Frame full body centered cleanly between the symmetric Left & Right studio panels
    const targetX = 0;
    const targetY = isNarrow ? 1.12 : 1.16;
    const dist = isNarrow ? 4.55 : 4.10;
    this.studioControls.target.set(targetX, targetY, 0);
    if (preset === 'back') {
      this.studioCamera.position.set(targetX, targetY + 0.16, -dist);
    } else if (preset === 'side') {
      this.studioCamera.position.set(dist, targetY + 0.16, 0.12);
    } else if (preset === 'reset') {
      this.studioCamera.position.set(dist * 0.34, targetY + 0.24, dist * 0.94);
    } else {
      this.studioCamera.position.set(targetX, targetY + 0.16, dist);
    }
    this.studioControls.update();
  }

  public setStudioControlMode(mode: 'rotate' | 'pan') {
    if (!this.studioControls) return;
    this.studioControls.mouseButtons = {
      LEFT: mode === 'pan' ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.studioControls.touches = {
      ONE: mode === 'pan' ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
  }

  public zoomStudio(factor: number) {
    if (!this.studioCamera || !this.studioControls) return;
    _camOffset.copy(this.studioCamera.position).sub(this.studioControls.target);
    const nextDist = THREE.MathUtils.clamp(_camOffset.length() * factor, 0.95, 7.2);
    _camOffset.setLength(nextDist);
    this.studioCamera.position.copy(this.studioControls.target).add(_camOffset);
    this.studioControls.update();
  }

  public toggleModal(modal: GameHUDState['activeModal']) {
    const prevModal = this.hudState.activeModal;
    const nextModal = prevModal === modal ? 'none' : modal;
    if (nextModal === 'character') {
      if (this.inTrain || this.inExpressTrain) {
        this.showNotification('Turun dari kereta (E) terlebih dahulu untuk membuka Studio Karakter.');
        return;
      }
      if (this.inCableCar) {
        this.showNotification('Turun dari kereta gantung (E) terlebih dahulu untuk membuka Studio Karakter.');
        return;
      }
      if (this.inFerrisWheel || this.activeParkRide) {
        this.showNotification('Turun dari wahana bermain (E) terlebih dahulu untuk membuka Studio Karakter.');
        return;
      }
      if (this.ridingDriverUid) {
        this.exitPassengerRide();
      }
      if (this.activeVehicle) {
        this.exitVehicle();
      }
      if (this.studioControls) {
        this.studioControls.enabled = false;
      }
    } else if (prevModal === 'character') {
      if (this.studioControls) {
        this.studioControls.enabled = false;
      }
    }
    if (nextModal === 'bus_transport') {
      this.hudState.busDestinations = this.world.getAllActiveBusStops();
    }
    if (nextModal === 'none') {
      this.hudState.activeRetailShopId = null;
      this.hudState.activeElevator = null;
    }
    this.hudState.activeModal = nextModal;
    this.emitHUD();
  }

  public selectElevatorFloor(floorIndex: number) {
    const elev = this.hudState.activeElevator;
    if (!elev || !elev.floors.length) return;
    const idx = THREE.MathUtils.clamp(floorIndex, 0, elev.floors.length - 1);
    const fl = elev.floors[idx];
    this.cancelFishing();
    this.playerPos.set(fl.spawnX, fl.y, fl.spawnZ);
    this.playerVelY = 0;
    this.isGrounded = true;
    this.playerRig.root.position.copy(this.playerPos);
    this.hudState.activeElevatorFloorIdx = idx;
    this.hudState.activeElevator = null;
    this.hudState.activeModal = 'none';
    soundSystem.playBikeBell();
    this.showNotification(
      fl.isRooftop
        ? `Tiba di ${fl.label} (${elev.buildingName})! Putar kamera 360° menikmati pemandangan kota.`
        : `Tiba di ${fl.label} (${elev.buildingName}).`
    );
    this.emitHUD();
  }

  public buyRetailItem(shopId: string, itemId: string) {
    const shop = SHOP_CATALOG[shopId];
    if (!shop) return;
    const item = shop.items.find((it) => it.id === itemId);
    if (!item) return;
    const isEn = (this.saveData.settings.language ?? 'id') === 'en';
    if (this.saveData.money < item.price) {
      this.showNotification(
        isEn
          ? `Not enough money to buy ${item.name} (${item.price}$T)!`
          : `Uang tidak cukup untuk membeli ${item.name} (${item.price}$T)!`
      );
      return;
    }
    this.saveData.money -= item.price;
    this.hudState.money = this.saveData.money;
    this.syncVaultInBackground({ action: 'buy_retail_item', shopId, itemId });

    const packs = this.saveData.energyPacks || { shieldCount: 0, turboCount: 0, mealCount: 0 };

    if (item.boostType === 'shield') {
      packs.shieldCount += 1;
      this.saveData.energyPacks = packs;
      this.stamina = 100;
      this.staminaShieldTimer = Math.max(this.staminaShieldTimer, 180);
      this.saveData.staminaShieldTimer = Math.ceil(this.staminaShieldTimer);
      this.lastSavedStamina = 100;
      this.lowStaminaWarned = false;
      this.saveData.stamina = 100;
      this.hudState.stamina = 100;
      this.hudState.staminaShieldTimer = Math.ceil(this.staminaShieldTimer);
      this.hudState.energyPacks = { ...packs };
      saveGameData(this.saveData);
      soundSystem.playCashRegister();
      this.showNotification(
        `Membeli ${item.emoji} ${item.name} (-${item.price}$T)! Stamina 100% + Perisai Stamina Aktif (75% lebih hemat tenaga)!`
      );
      this.emitHUD();
      return;
    }

    if (item.boostType === 'turbo') {
      packs.turboCount += 1;
      this.saveData.energyPacks = packs;
      this.hudState.energyPacks = { ...packs };
      saveGameData(this.saveData);
      soundSystem.playCashRegister();
      this.showNotification(
        `${item.emoji} ${item.name} disimpan di Tas Stamina! Aktifkan lewat HUD atau menu Tugas & Job -> Bonus Stamina.`
      );
      this.emitHUD();
      return;
    }

    // Eating any food or drink from shops refills stamina to 100% (lasts 5 full in-game days)
    const isFoodOrDrink =
      item.id !== 'sv_plush' && item.id !== 'ag_fertilizer' && item.id !== 'ag_seeds';
    if (isFoodOrDrink) {
      this.stamina = 100;
      this.lastSavedStamina = 100;
      this.lowStaminaWarned = false;
      this.saveData.stamina = 100;
      this.hudState.stamina = 100;
    }

    // Check active food_shop or farm_supply courier order (buy from ANY matching shop!)
    let fulfilledFoodOrder = false;
    if (
      item.matchTag &&
      this.activeCourierJob &&
      (this.activeCourierJob.jobKind === 'food_shop' || this.activeCourierJob.jobKind === 'farm_supply') &&
      !this.activeCourierJob.pickedUp &&
      this.activeCourierJob.requiredItemTag === item.matchTag
    ) {
      this.activeCourierJob.pickedUp = true;
      this.hudState.activeCourierJob = { ...this.activeCourierJob };
      fulfilledFoodOrder = true;
    } else if (item.matchTag) {
      const tags = Array.isArray(this.saveData.purchasedShopTags) ? [...this.saveData.purchasedShopTags] : [];
      if (tags.length < 10) {
        tags.push(item.matchTag);
        this.saveData.purchasedShopTags = tags;
        this.hudState.purchasedShopTags = [...tags];
      }
    }

    saveGameData(this.saveData);
    soundSystem.playCashRegister();

    if (fulfilledFoodOrder && this.activeCourierJob) {
      soundSystem.playBikeBell();
      this.hudState.activeModal = 'none';
      this.hudState.activeRetailShopId = null;
      this.showNotification(
        `Pesanan ${item.emoji} ${item.name} cocok dengan order kurir! Antar ke ${this.activeCourierJob.dropoffLabel} (+${this.activeCourierJob.reward}$T).`
      );
    } else if (item.boostType === 'speed') {
      this.speedBoostTimer = Math.max(this.speedBoostTimer, 30);
      this.hudState.speedBoostTimer = Math.ceil(this.speedBoostTimer);
      this.showNotification(
        isEn
          ? `Ate ${item.emoji} ${item.name}! (-${item.price}$T) · Stamina 100% + Sprint Boost 30s!`
          : `Menikmati ${item.emoji} ${item.name}! (-${item.price}$T) · Stamina 100% + Lari Cepat 30 dtk!`
      );
    } else if (isFoodOrDrink) {
      if (item.boostType === 'energy') {
        this.speedBoostTimer = Math.max(this.speedBoostTimer, 18);
        this.hudState.speedBoostTimer = Math.ceil(this.speedBoostTimer);
      }
      this.showNotification(
        isEn
          ? `Delicious ${item.emoji} ${item.name}! (-${item.price}$T) · Stamina restored to 100%!`
          : `Nikmatnya ${item.emoji} ${item.name}! (-${item.price}$T) · Stamina Penuh 100%!`
      );
    } else {
      this.showNotification(
        isEn
          ? `Purchased ${item.emoji} ${item.name}! (-${item.price}$T) · Thank you!`
          : `Membeli ${item.emoji} ${item.name}! (-${item.price}$T) · Terima kasih sudah berbelanja!`
      );
    }
    this.emitHUD();
  }

  public setCharacterPreviewFacing(facing: 'front' | 'side' | 'back' | 'reset') {
    this.resetStudioView(facing);
  }

  public setStudioCameraPreset(preset: 'front' | 'side' | 'back' | 'reset') {
    this.resetStudioView(preset);
  }

  public setStudioBackground(bg: 'slate' | 'sky' | 'cream' | 'midnight') {
    this.studioBgMode = bg;
    if (!this.studioScene) return;
    const palette: Record<
      'slate' | 'sky' | 'cream' | 'midnight',
      { bg: number; floor: number; plinth: number }
    > = {
      slate: { bg: 0x0f172a, floor: 0x0b1120, plinth: 0x1e293b },
      sky: { bg: 0x7dd3fc, floor: 0x38bdf8, plinth: 0xe0f2fe },
      cream: { bg: 0xfef3c7, floor: 0xfde68a, plinth: 0xfffbeb },
      midnight: { bg: 0x090b1a, floor: 0x060814, plinth: 0x171b36 },
    };
    const p = palette[bg];
    this.studioScene.background = new THREE.Color(p.bg);
    this.studioScene.fog = new THREE.FogExp2(p.bg, 0.036);
    if (this.studioFloorMat) this.studioFloorMat.color.setHex(p.floor);
    if (this.studioPlinthMat) this.studioPlinthMat.color.setHex(p.plinth);
  }

  public loadCharacterConfiguration(next: CharacterConfig) {
    const clean = cloneStudioCharacterConfig(next);
    clean.updatedAt = new Date().toISOString();
    this.saveData.characterConfig = clean;
    this.hudState.characterConfig = cloneStudioCharacterConfig(clean);
    saveActiveCharacter(clean);
    this.persistProgress(true);
    this.rebuildPlayerRig();
    this.forcePresencePublish();
    this.emitHUD();
  }

  public randomizeCharacterConfig() {
    this.loadCharacterConfiguration(DEFAULT_CHARACTER_CONFIG);
  }

  public resetCharacterConfig() {
    const fresh = cloneStudioCharacterConfig(DEFAULT_CHARACTER_CONFIG);
    this.hudState.characterActiveAnim = 'idle';
    this.hudState.characterIdlePose = 'none';
    this.loadCharacterConfiguration(fresh);
  }

  public playCharacterAnimation(anim: AnimationId) {
    this.hudState.characterActiveAnim = anim;
    if (anim === 'wave' || anim === 'celebrate' || anim === 'dance' || anim === 'interact') {
      this.playerRig?.controller.playAnimation(anim, false);
    }
    this.emitHUD();
  }

  public triggerCharacterIdlePose() {
    this.hudState.characterActiveAnim = 'idle';
    this.playerRig?.controller.triggerRandomIdlePoseNow();
    this.emitHUD();
  }

  public changeCharacterEmotion(emotion: EmotionId) {
    this.saveData.characterConfig.face.emotion = emotion;
    this.hudState.characterConfig = cloneStudioCharacterConfig(this.saveData.characterConfig);
    this.playerRig?.faceController.setEmotion(emotion);
    saveGameData(this.saveData);
    this.emitHUD();
  }

  public async exportStudioCharacterGLB(): Promise<void> {
    if (!this.playerRig) return;
    const safe = (this.saveData.characterConfig.name || 'character').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
    const { exportGroupToGLB } = await import('../engine/characterApi');
    await exportGroupToGLB(this.playerRig.baseRig.root, `${safe}.glb`);
    this.showNotification('Model 3D karakter berhasil diekspor ke format GLB!');
  }

  public captureStudioPreviewPNG(download: boolean): string | null {
    if (!this.renderer || !this.scene || !this.camera) return null;
    try {
      this.renderer.render(this.scene, this.camera);
      const dataUrl = this.renderer.domElement.toDataURL('image/png');
      if (download) {
        const a = document.createElement('a');
        const safe = (this.saveData.characterConfig.name || 'character').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
        a.href = dataUrl;
        a.download = `${safe}_preview.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        this.showNotification('Screenshot PNG karakter berhasil diunduh!');
      }
      return dataUrl;
    } catch {
      return null;
    }
  }

  public updateCharacterAppearance(partial: Partial<CharacterAppearance>) {
    this.saveData.character = { ...this.saveData.character, ...partial };
    this.hudState.character = { ...this.saveData.character };
    saveGameData(this.saveData);
    this.rebuildPlayerRig();
    this.emitHUD();
  }

  public randomizeCharacterAppearance() {
    this.randomizeCharacterConfig();
  }

  private rebuildPlayerRig() {
    const oldRig = this.playerRig;
    const wasRodVisible = oldRig ? oldRig.fishingRod.visible : false;
    const oldBobberPos = oldRig ? oldRig.bobber.position.clone() : new THREE.Vector3();
    const oldBobberVisible = oldRig ? oldRig.bobber.visible : false;

    if (oldRig) {
      oldRig.root.parent?.remove(oldRig.root);
      this.scene.remove(oldRig.bobber);
      disposeWorldPlayerRig(oldRig);
    }

    this.playerRig = buildWorldPlayerRig(this.saveData.characterConfig, true);
    this.hudState.characterTriangles = this.playerRig.triangleCount;
    this.hudState.characterMaterials = this.playerRig.materialCount;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    const shouldHideRig =
      this.hideCharacter ||
      ((this.inTrain || this.inExpressTrain || this.inCableCar) && this.cameraMode === 'hood') ||
      (this.inFerrisWheel && this.cameraMode !== 'far_chase') ||
      (!this.ridingDriverUid &&
        this.activeVehicle !== null &&
        (!this.activeVehicle.hasOpenCabin ||
          (this.activeVehicle.type === 'helicopter' && this.cameraMode === 'hood')));
    this.playerRig.root.visible = !shouldHideRig;
    this.playerRig.fishingRod.visible = wasRodVisible;
    this.playerRig.bobber.position.copy(oldBobberPos);
    this.playerRig.bobber.visible = oldBobberVisible;
    this.scene.add(this.playerRig.root);
    this.scene.add(this.playerRig.bobber);

    if (this.inTrain || this.inExpressTrain || this.inCableCar) {
      this.syncActiveTransitPlayerRig();
    } else if (this.activeVehicle && this.activeVehicle.hasOpenCabin) {
      this.attachPlayerRigToVehicle(this.activeVehicle);
    }
    this.playerRig.root.visible = !shouldHideRig;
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

  private restoreHiddenExteriorVehicle() {
    if (this.hiddenExteriorVehicle) {
      this.hiddenExteriorVehicle.group.visible = true;
      this.hiddenExteriorVehicle = null;
    }
  }

  private restoreHiddenFerrisCabin() {
    if (this.hiddenFerrisCabin) {
      this.hiddenFerrisCabin.visible = true;
      this.hiddenFerrisCabin = null;
    }
  }

  private restoreHiddenCockpitTargets() {
    this.restoreHiddenExteriorVehicle();
    this.restoreHiddenFerrisCabin();
  }

  public toggleHideCharacter() {
    this.hideCharacter = !this.hideCharacter;
    this.hudState.hideCharacter = this.hideCharacter;

    if (this.hideCharacter) {
      this.camPitch = 0.05;
      if (this.activeVehicle) {
        this.camYaw = this.activeVehicle.group.rotation.y;
      } else if (!this.inFerrisWheel && !this.inTrain && !this.inExpressTrain && !this.inCableCar) {
        this.camYaw = this.playerYaw;
      }
      if (this.playerRig && this.hudState.activeModal !== 'character') {
        this.playerRig.root.visible = false;
      }
      this.showNotification(
        this.saveData.settings.language === 'en'
          ? 'Character Hidden (First-Person POV Active)'
          : 'Karakter Disembunyikan — Kamera POV Langsung Aktif'
      );
    } else {
      this.restoreHiddenExteriorVehicle();
      if (!this.inFerrisWheel) {
        this.restoreHiddenFerrisCabin();
        this.cockpitSystem?.hide();
      }
      if (this.playerRig) {
        const shouldHideRig =
          ((this.inTrain || this.inExpressTrain || this.inCableCar) && this.cameraMode === 'hood') ||
          this.inFerrisWheel ||
          (!this.ridingDriverUid &&
            this.activeVehicle !== null &&
            (!this.activeVehicle.hasOpenCabin ||
              (this.activeVehicle.type === 'helicopter' && this.cameraMode === 'hood')));
        this.playerRig.root.visible = !shouldHideRig;
      }
      this.camPitch = 0.34;
      this.showNotification(
        this.saveData.settings.language === 'en'
          ? 'Character Shown (Third-Person Camera)'
          : 'Karakter Ditampilkan Kembali'
      );
    }
    this.emitHUD();
  }

  public toggleMissions() {
    const next = !this.saveData.missionsActive;
    this.saveData.missionsActive = next;
    this.hudState.missionsActive = next;
    const am = next ? this.getFirstIncompleteMission() : null;
    this.hudState.activeMission = am;
    this.hudState.activeMissionTimeLeft =
      am?.timeLimitSec !== undefined ? Math.ceil(am.timeLeftSec ?? am.timeLimitSec) : null;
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
      this.assignNextCourierJob(true, { autoAccept: false });
    } else {
      if (
        this.activeCourierJob &&
        this.activeCourierJob.jobKind !== 'clean_house' &&
        this.activeCourierJob.jobKind !== 'repair_house'
      ) {
        this.activeCourierJob = null;
        this.hudState.activeCourierJob = null;
      }
      if (
        this.pendingJobOffer &&
        this.pendingJobOffer.jobKind !== 'clean_house' &&
        this.pendingJobOffer.jobKind !== 'repair_house'
      ) {
        this.pendingJobOffer = null;
        this.hudState.pendingJobOffer = null;
      }
      this.showNotification('Notifikasi Job Kurir / Driver Dinonaktifkan.');
      this.emitHUD();
    }
  }

  public toggleServiceJob() {
    const next = !this.serviceJobActive;
    this.serviceJobActive = next;
    this.hudState.serviceJobActive = next;
    if (next) {
      this.requestJobOffer(this.courierSeed % 2 === 0 ? 'clean_house' : 'repair_house');
    } else {
      if (
        this.activeCourierJob &&
        (this.activeCourierJob.jobKind === 'clean_house' || this.activeCourierJob.jobKind === 'repair_house')
      ) {
        this.activeCourierJob = null;
        this.hudState.activeCourierJob = null;
      }
      if (
        this.pendingJobOffer &&
        (this.pendingJobOffer.jobKind === 'clean_house' || this.pendingJobOffer.jobKind === 'repair_house')
      ) {
        this.pendingJobOffer = null;
        this.hudState.pendingJobOffer = null;
      }
      this.showNotification('Notifikasi Layanan Jasa Rumah Dinonaktifkan.');
      this.emitHUD();
    }
  }

  private buildJobOffer(preferredCategory?: JobCategory, preferredScope?: JobScope): CourierJob {
    this.courierSeed += 1;
    const categoryPool: JobCategory[] = [
      'food_shop',
      'fresh_fish',
      'farm_supply',
      'farm_harvest',
      'parcel',
      'passenger',
    ];
    const jobKind: JobCategory =
      preferredCategory ?? categoryPool[this.courierSeed % categoryPool.length];
    const scope: JobScope =
      preferredScope ?? (this.courierSeed % 3 === 0 ? 'inter_city' : 'in_city');
    const variance = 0.88 + Math.random() * 0.28; // natural varied earnings

    if (jobKind === 'clean_house' || jobKind === 'repair_house') {
      const candidates = SERVICE_HOUSE_NODES.filter((n) => n.scope === scope);
      const node =
        candidates[Math.floor(Math.random() * candidates.length)] ||
        SERVICE_HOUSE_NODES[this.courierSeed % SERVICE_HOUSE_NODES.length];
      const basePay =
        jobKind === 'repair_house'
          ? scope === 'inter_city'
            ? 340
            : 215
          : scope === 'inter_city'
            ? 280
            : 165;
      const reward = Math.max(110, Math.min(520, Math.round(basePay * variance)));
      const durationSec = jobKind === 'repair_house' ? 7 : 5;
      const isClean = jobKind === 'clean_house';
      return {
        id: `svc_${Date.now()}_${this.courierSeed}`,
        title: isClean ? 'Jasa Bersihkan Rumah' : 'Jasa Perbaiki Rumah',
        jobKind,
        scope,
        cityLabel: scope === 'inter_city' ? 'Antar Kota' : 'Dalam Kota',
        pickupLabel: node.label,
        dropoffLabel: node.label,
        pickupPos: { x: node.x, z: node.z },
        dropoffPos: { x: node.x, z: node.z },
        pickedUp: false,
        reward,
        xpReward: scope === 'inter_city' ? 42 : 28,
        serviceDurationSec: durationSec,
        hintId: isClean
          ? `Datang ke ${node.label} lalu tekan (E) untuk mulai membersihkan rumah!`
          : `Datang ke ${node.label} lalu tekan (E) untuk memperbaiki rumah!`,
        hintEn: isClean
          ? `Go to ${node.label} and press (E) to clean the house!`
          : `Go to ${node.label} and press (E) to repair the house!`,
      };
    }

    if (jobKind === 'farm_supply' || jobKind === 'farm_harvest') {
      const px = this.playerPos.x;
      const pz = this.playerPos.z;
      const searchSpan = scope === 'inter_city' ? 1450 : 720;
      const allFarms = getPlantationsInBounds(px, pz, searchSpan);
      const sortedFarms = [...allFarms].sort(
        (a, b) => Math.hypot(a.dropX - px, a.dropZ - pz) - Math.hypot(b.dropX - px, b.dropZ - pz)
      );
      const scopedFarms =
        scope === 'inter_city'
          ? sortedFarms.filter((f) => Math.hypot(f.dropX - px, f.dropZ - pz) >= 240)
          : sortedFarms.filter((f) => Math.hypot(f.dropX - px, f.dropZ - pz) <= 460);
      const farmPool = scopedFarms.length > 0 ? scopedFarms : sortedFarms;
      const chosenFarm =
        farmPool.length > 0
          ? farmPool[(this.courierSeed + Math.floor(Math.random() * farmPool.length)) % farmPool.length]
          : null;
      const farmLabel = chosenFarm ? chosenFarm.title : 'Perkebunan Dataran Tinggi';
      const farmPos = chosenFarm
        ? { x: chosenFarm.dropX, z: chosenFarm.dropZ }
        : { x: 0, z: 240 };

      if (jobKind === 'farm_supply') {
        const shops = getAgriShopsInBounds(px, pz, 1100);
        shops.sort(
          (a, b) => Math.hypot(a.dropX - px, a.dropZ - pz) - Math.hypot(b.dropX - px, b.dropZ - pz)
        );
        const nearestShop = shops[0] ?? CORE_AGRI_SHOP_DEF;
        const supplySpecs: Array<{ tag: 'fertilizer' | 'seeds'; name: string; tipBase: number }> = [
          { tag: 'fertilizer', name: 'Karung Pupuk Organik & NPK 🧪', tipBase: 165 },
          { tag: 'seeds', name: 'Bibit Unggul Sayur & Teh 🌱', tipBase: 175 },
        ];
        const spec = supplySpecs[this.courierSeed % supplySpecs.length];
        const dist = Math.hypot(farmPos.x - nearestShop.dropX, farmPos.z - nearestShop.dropZ);
        const reward = Math.max(
          150,
          Math.min(760, Math.round((spec.tipBase + dist * 0.44 + (scope === 'inter_city' ? 95 : 0)) * variance))
        );
        return {
          id: `fsp_${Date.now()}_${this.courierSeed}`,
          title: `Kirim Suplai Tani: ${spec.name}`,
          jobKind: 'farm_supply',
          scope,
          cityLabel: scope === 'inter_city' ? 'Antar Kota' : 'Dalam Kota',
          pickupLabel: nearestShop.title,
          dropoffLabel: farmLabel,
          pickupPos: { x: nearestShop.dropX, z: nearestShop.dropZ },
          dropoffPos: farmPos,
          pickedUp: false,
          reward,
          xpReward: scope === 'inter_city' ? 46 : 32,
          requiredItemTag: spec.tag,
          requiredItemName: spec.name,
          hintId: `Beli ${spec.name} di ${nearestShop.title} (atau Toko Pupuk mana saja), lalu antar ke ${farmLabel}!`,
          hintEn: `Buy ${spec.name} at ${nearestShop.title} (or any Agri Shop), then deliver to ${farmLabel}!`,
        };
      }

      // farm_harvest: pick up fresh harvest at plantation -> deliver to Gudang Hasil Tani or Rumah Warga
      const cropNames: Record<string, string> = {
        tea: 'Pucuk Teh Pegunungan 🍃',
        corn: 'Jagung Manis Panen Kebun 🌽',
        tomato: 'Tomat Segar Perkebunan 🍅',
        mixed: 'Hasil Panen Sayur & Buah 🧺',
      };
      const harvestName = cropNames[chosenFarm?.cropType ?? 'mixed'] ?? 'Hasil Panen Kebun 🧺';
      const toHouse = this.courierSeed % 9 >= 5; // ~55% Gudang Hasil Tani, ~45% Rumah Warga
      let dropLabel = CORE_WAREHOUSE_DEF.title;
      let dropPos = { x: CORE_WAREHOUSE_DEF.dropX, z: CORE_WAREHOUSE_DEF.dropZ };

      if (toHouse) {
        const houseCandidates = SERVICE_HOUSE_NODES.filter((n) => n.scope === scope);
        const housePool = houseCandidates.length > 0 ? houseCandidates : SERVICE_HOUSE_NODES;
        const houseNode = housePool[this.courierSeed % housePool.length];
        dropLabel = houseNode.label;
        dropPos = { x: houseNode.x, z: houseNode.z };
      } else {
        const warehouses = getWarehousesInBounds(px, pz, searchSpan);
        warehouses.sort(
          (a, b) =>
            Math.hypot(a.dropX - farmPos.x, a.dropZ - farmPos.z) -
            Math.hypot(b.dropX - farmPos.x, b.dropZ - farmPos.z)
        );
        const scopedWh =
          scope === 'inter_city' && warehouses.length > 1 ? warehouses[1] : warehouses[0];
        const chosenWh = scopedWh ?? CORE_WAREHOUSE_DEF;
        dropLabel = chosenWh.title;
        dropPos = { x: chosenWh.dropX, z: chosenWh.dropZ };
      }

      const dist = Math.hypot(dropPos.x - farmPos.x, dropPos.z - farmPos.z);
      const reward = Math.max(
        170,
        Math.min(820, Math.round((185 + dist * 0.45 + (scope === 'inter_city' ? 110 : 0)) * variance))
      );
      return {
        id: `fhv_${Date.now()}_${this.courierSeed}`,
        title: `Angkut Panen: ${harvestName}`,
        jobKind: 'farm_harvest',
        scope,
        cityLabel: scope === 'inter_city' ? 'Antar Kota' : 'Dalam Kota',
        pickupLabel: farmLabel,
        dropoffLabel: dropLabel,
        pickupPos: farmPos,
        dropoffPos: dropPos,
        pickedUp: false,
        reward,
        xpReward: scope === 'inter_city' ? 48 : 34,
        hintId: `Ambil ${harvestName} di ${farmLabel}, lalu angkut ke ${dropLabel}!`,
        hintEn: `Pick up ${harvestName} at ${farmLabel}, then deliver to ${dropLabel}!`,
      };
    }

    const dropPool = scope === 'inter_city' ? COURIER_INTER_CITY_NODES : COURIER_IN_CITY_NODES;
    const dropNode =
      dropPool[(this.courierSeed * 3 + Math.floor(Math.random() * dropPool.length)) % dropPool.length];

    if (jobKind === 'food_shop') {
      const foodSpecs: Array<{
        tag: 'donut' | 'coffee' | 'bakso' | 'popcorn';
        name: string;
        shopLabel: string;
        shopPos: { x: number; z: number };
        tipBase: number;
      }> = [
        {
          tag: 'donut',
          name: 'Donat Glaze Manis 🍩',
          shopLabel: 'Kedai Mana Saja (Donat tersedia di semua kedai)',
          shopPos: RETAIL_SHOP_LOCATIONS[1],
          tipBase: 145,
        },
        {
          tag: 'coffee',
          name: 'Es Kopi Susu Gula Aren 🧋',
          shopLabel: 'Kafe Kopi Senja & Bakery',
          shopPos: RETAIL_SHOP_LOCATIONS[1],
          tipBase: 135,
        },
        {
          tag: 'bakso',
          name: 'Bakso / Mie Ayam Hangat 🍜',
          shopLabel: 'Warung Bakso & Mie Juara',
          shopPos: RETAIL_SHOP_LOCATIONS[2],
          tipBase: 155,
        },
        {
          tag: 'popcorn',
          name: 'Popcorn Karamel Besar 🍿',
          shopLabel: 'Toko Suvenir & Jajanan Taman',
          shopPos: RETAIL_SHOP_LOCATIONS[3],
          tipBase: 140,
        },
      ];
      // Bias slightly toward donut so user's explicit donut delivery scenario shines frequently
      const spec = this.courierSeed % 2 === 1 ? foodSpecs[0] : foodSpecs[this.courierSeed % foodSpecs.length];
      const dist = Math.hypot(dropNode.x - spec.shopPos.x, dropNode.z - spec.shopPos.z);
      const reward = Math.max(
        110,
        Math.min(680, Math.round((spec.tipBase + dist * 0.42 + (scope === 'inter_city' ? 90 : 0)) * variance))
      );
      return {
        id: `food_${Date.now()}_${this.courierSeed}`,
        title: `Antar Makanan: ${spec.name}`,
        jobKind: 'food_shop',
        scope,
        cityLabel: scope === 'inter_city' ? 'Antar Kota' : 'Dalam Kota',
        pickupLabel: spec.shopLabel,
        dropoffLabel: dropNode.label,
        pickupPos: { x: spec.shopPos.x, z: spec.shopPos.z },
        dropoffPos: { x: dropNode.x, z: dropNode.z },
        pickedUp: false,
        reward,
        xpReward: scope === 'inter_city' ? 40 : 25,
        requiredItemTag: spec.tag,
        requiredItemName: spec.name,
        hintId: `Beli ${spec.name} di ${spec.shopLabel}, lalu antarkan ke ${dropNode.label}!`,
        hintEn: `Buy ${spec.name} at ${spec.shopLabel}, then deliver to ${dropNode.label}!`,
      };
    }

    if (jobKind === 'fresh_fish') {
      const fishPool = FISH_CATALOG.slice(0, 4); // Common..Epic
      const fishTpl = fishPool[this.courierSeed % fishPool.length];
      const dist = Math.hypot(dropNode.x - 58, dropNode.z - 45);
      const baseCostCompensation = Math.round(fishTpl.price * 1.25);
      const reward = Math.max(
        140,
        Math.min(
          740,
          Math.round((baseCostCompensation + 95 + dist * 0.45 + (scope === 'inter_city' ? 110 : 0)) * variance)
        )
      );
      return {
        id: `fishjob_${Date.now()}_${this.courierSeed}`,
        title: `Pesanan Ikan Segar: ${fishTpl.name}`,
        jobKind: 'fresh_fish',
        scope,
        cityLabel: scope === 'inter_city' ? 'Antar Kota' : 'Dalam Kota',
        pickupLabel: 'Mancing di Danau / Beli di Pasar Ikan (X:58, Z:45)',
        dropoffLabel: dropNode.label,
        pickupPos: { x: 58, z: 45 },
        dropoffPos: { x: dropNode.x, z: dropNode.z },
        pickedUp: false,
        reward,
        xpReward: scope === 'inter_city' ? 45 : 30,
        requiredFishRarity: fishTpl.rarity,
        requiredFishName: fishTpl.name,
        hintId: `Pancing ${fishTpl.name} (${fishTpl.rarity}) atau beli langsung di Pasar Ikan, lalu antar ke ${dropNode.label}!`,
        hintEn: `Catch ${fishTpl.name} (${fishTpl.rarity}) or buy it at Fish Market, then deliver to ${dropNode.label}!`,
      };
    }

    // parcel or passenger
    const pickPool = COURIER_IN_CITY_NODES;
    let pickupNode = pickPool[(this.courierSeed * 3) % pickPool.length];
    let finalDrop = dropNode;
    if (finalDrop.label === pickupNode.label) {
      finalDrop = dropPool[(this.courierSeed + 1) % dropPool.length];
    }
    const dist = Math.hypot(finalDrop.x - pickupNode.x, finalDrop.z - pickupNode.z);
    const baseFee = jobKind === 'passenger' ? 135 : 115;
    const reward = Math.max(
      110,
      Math.min(720, Math.round((baseFee + dist * 0.46 + (scope === 'inter_city' ? 85 : 0)) * variance))
    );
    return {
      id: `${jobKind}_${Date.now()}_${this.courierSeed}`,
      title: jobKind === 'passenger' ? 'Antar Penumpang (Driver)' : 'Antar Barang / Paket',
      jobKind,
      scope,
      cityLabel: scope === 'inter_city' ? 'Antar Kota' : 'Dalam Kota',
      pickupLabel: pickupNode.label,
      dropoffLabel: finalDrop.label,
      pickupPos: { x: pickupNode.x, z: pickupNode.z },
      dropoffPos: { x: finalDrop.x, z: finalDrop.z },
      pickedUp: false,
      reward,
      xpReward: scope === 'inter_city' ? 40 : 25,
      hintId:
        jobKind === 'passenger'
          ? `Jemput penumpang di ${pickupNode.label}, lalu antarkan ke ${finalDrop.label}!`
          : `Ambil paket di ${pickupNode.label}, lalu antarkan ke ${finalDrop.label}!`,
      hintEn:
        jobKind === 'passenger'
          ? `Pick up passenger at ${pickupNode.label}, then drop off at ${finalDrop.label}!`
          : `Pick up parcel at ${pickupNode.label}, then deliver to ${finalDrop.label}!`,
    };
  }

  private assignNextCourierJob(announce: boolean, opts?: { autoAccept?: boolean; category?: JobCategory; scope?: JobScope }) {
    const offer = this.buildJobOffer(opts?.category, opts?.scope);
    if (opts?.autoAccept) {
      this.acceptJobOfferObject(offer, announce);
      return;
    }
    this.pendingJobOffer = offer;
    this.hudState.pendingJobOffer = { ...offer };
    if (announce) {
      soundSystem.playBikeBell();
      this.showNotification(
        `🔔 Order Masuk [${offer.cityLabel}]: ${offer.title} (+${offer.reward}$T)! Tekan Terima Tugas.`
      );
    }
    this.emitHUD();
  }

  public requestJobOffer(preferredCategory?: JobCategory, preferredScope?: JobScope) {
    if (preferredCategory === 'clean_house' || preferredCategory === 'repair_house') {
      this.serviceJobActive = true;
      this.hudState.serviceJobActive = true;
    } else {
      this.saveData.courierJobActive = true;
      this.hudState.courierJobActive = true;
      saveGameData(this.saveData);
    }
    this.assignNextCourierJob(true, { category: preferredCategory, scope: preferredScope });
  }

  private acceptJobOfferObject(offer: CourierJob, announce: boolean) {
    const accepted = { ...offer };

    // Auto-check if player ALREADY holds required shop/agri tag or fresh fish in bag!
    if ((accepted.jobKind === 'food_shop' || accepted.jobKind === 'farm_supply') && accepted.requiredItemTag) {
      const tags = Array.isArray(this.saveData.purchasedShopTags) ? this.saveData.purchasedShopTags : [];
      const tagIdx = tags.indexOf(accepted.requiredItemTag);
      if (tagIdx !== -1) {
        tags.splice(tagIdx, 1);
        this.saveData.purchasedShopTags = tags;
        this.hudState.purchasedShopTags = [...tags];
        accepted.pickedUp = true;
        saveGameData(this.saveData);
      }
    } else if (accepted.jobKind === 'fresh_fish' && accepted.requiredFishRarity) {
      const hasFish = this.saveData.inventory.some((f) => f.rarity === accepted.requiredFishRarity);
      if (hasFish) {
        accepted.pickedUp = true;
      }
    }

    this.activeCourierJob = accepted;
    this.pendingJobOffer = null;
    this.hudState.activeCourierJob = { ...accepted };
    this.hudState.pendingJobOffer = null;
    if (accepted.jobKind === 'clean_house' || accepted.jobKind === 'repair_house') {
      this.serviceJobActive = true;
      this.hudState.serviceJobActive = true;
    } else {
      this.saveData.courierJobActive = true;
      this.hudState.courierJobActive = true;
      saveGameData(this.saveData);
    }

    if (announce) {
      soundSystem.playBikeBell();
      if (accepted.pickedUp) {
        this.showNotification(
          `Tugas Diterima! Pesanan sudah ada di tasmu — langsung antar ke ${accepted.dropoffLabel} (+${accepted.reward}$T)!`
        );
      } else {
        this.showNotification(`Tugas Diterima [${accepted.cityLabel}]: ${accepted.hintId}`);
      }
    }
    this.emitHUD();
  }

  public acceptPendingJobOffer() {
    if (!this.pendingJobOffer) return;
    this.acceptJobOfferObject(this.pendingJobOffer, true);
  }

  public declineOrNextJobOffer(closeOnly = false) {
    if (closeOnly) {
      this.pendingJobOffer = null;
      this.hudState.pendingJobOffer = null;
      this.emitHUD();
      return;
    }
    const prevKind = this.pendingJobOffer?.jobKind;
    const isService = prevKind === 'clean_house' || prevKind === 'repair_house';
    this.assignNextCourierJob(true, {
      category: isService ? (prevKind === 'clean_house' ? 'repair_house' : 'clean_house') : undefined,
    });
  }

  public cancelActiveJob() {
    this.activeCourierJob = null;
    this.activeServiceTask = null;
    this.hudState.activeCourierJob = null;
    this.hudState.activeServiceTask = null;
    this.showNotification('Tugas aktif dibatalkan.');
    this.emitHUD();
  }

  private startServiceWork(job: CourierJob) {
    if (this.activeServiceTask) return;
    if (this.activeVehicle) this.exitVehicle();
    const speedMult = this.turboBoostTimer > 0 ? 2.0 : this.stamina >= 80 ? 1.25 : 1.0;
    const durationSec = job.serviceDurationSec ?? (job.jobKind === 'repair_house' ? 7 : 5);
    this.activeServiceTask = {
      jobId: job.id,
      title: job.title,
      mode: job.jobKind === 'repair_house' ? 'repair_house' : 'clean_house',
      locationLabel: job.pickupLabel,
      progress: 0,
      durationSec,
      reward: job.reward,
      speedMult,
    };
    this.hudState.activeServiceTask = { ...this.activeServiceTask };
    soundSystem.playBikeBell();
    this.showNotification(
      job.jobKind === 'repair_house'
        ? `Memulai perbaikan rumah di ${job.pickupLabel}...`
        : `Memulai pembersihan rumah di ${job.pickupLabel}...`
    );
    this.emitHUD();
  }

  private completeActiveServiceTask() {
    const task = this.activeServiceTask;
    const job = this.activeCourierJob;
    if (!task) return;
    this.activeServiceTask = null;
    this.hudState.activeServiceTask = null;

    const reward = task.reward;
    this.saveData.money += reward;
    const nextStreak = (this.saveData.jobStreak ?? 0) + 1;
    this.saveData.jobStreak = nextStreak;
    let streakMsg = '';
    if (nextStreak % 3 === 0) {
      const packs = this.saveData.energyPacks || { shieldCount: 0, turboCount: 0, mealCount: 0 };
      packs.mealCount += 1;
      this.saveData.energyPacks = packs;
      this.hudState.energyPacks = { ...packs };
      streakMsg = ' · 🔥 Streak x3: Bonus +1 Paket Makan Stamina!';
    }
    this.hudState.jobStreak = nextStreak;
    this.hudState.money = this.saveData.money;
    this.syncVaultInBackground({ action: 'claim_service_reward', amount: reward });
    this.gainXp(job?.xpReward ?? 32);
    this.advanceMission(task.mode === 'clean_house' ? 'm_service_clean' : 'm_service_repair', 1);
    this.completeTutorialStep('work');
    this.completeTutorialStep('earn');
    this.persistProgress(true);
    soundSystem.playMissionComplete();
    this.showNotification(`${task.title} selesai! Bayaran +${reward}$T${streakMsg}`);

    this.activeCourierJob = null;
    this.hudState.activeCourierJob = null;
    if (this.serviceJobActive) {
      this.assignNextCourierJob(true, {
        category: task.mode === 'clean_house' ? 'repair_house' : 'clean_house',
      });
    } else {
      this.emitHUD();
    }
  }

  public startRandomRushMission(scope: JobScope = 'in_city') {
    const pool = RUSH_DESTINATIONS.filter((d) => d.scope === scope);
    const chosen = pool[Math.floor(Math.random() * pool.length)] || RUSH_DESTINATIONS[0];
    this.timedRushMission = {
      id: `rush_${Date.now()}`,
      title: `Misi Kilat [${scope === 'inter_city' ? 'Antar Kota' : 'Dalam Kota'}]`,
      destinationName: chosen.label,
      targetPos: { x: chosen.x, z: chosen.z },
      timeLeftSec: chosen.sec,
      timeLimitSec: chosen.sec,
      reward: chosen.reward,
      status: 'active',
    };
    this.hudState.timedRushMission = { ...this.timedRushMission };
    soundSystem.playBikeBell();
    this.showNotification(
      `⏱️ Misi Kilat Dimulai: Pergi ke ${chosen.label} dalam ${chosen.sec} detik (+${chosen.reward}$T)!`
    );
    this.emitHUD();
  }

  public restartTimedMission(missionId: string) {
    const m = this.missions.find((item) => item.id === missionId);
    if (!m || m.completed || !m.timeLimitSec) return;
    m.timeLeftSec = m.timeLimitSec;
    this.saveData.missionsActive = true;
    this.hudState.missionsActive = true;
    // Move this mission to active slot focus if user restarted it
    this.hudState.activeMission = { ...m };
    this.hudState.activeMissionTimeLeft = m.timeLimitSec;
    this.timedStoryNotifiedId = null;
    soundSystem.playBikeBell();
    this.showNotification(`⏱️ Timer diulang: ${m.title} (${m.timeLimitSec} detik)!`);
    this.emitHUD();
  }

  public claimStarterStaminaBonus() {
    if (this.saveData.staminaBonusClaimed) {
      this.showNotification('Bonus Modal Stamina sudah pernah diklaim!');
      return;
    }
    this.saveData.staminaBonusClaimed = true;
    this.saveData.money += 150;
    const packs = this.saveData.energyPacks || { shieldCount: 0, turboCount: 0, mealCount: 0 };
    packs.shieldCount += 1;
    packs.turboCount += 2;
    packs.mealCount += 2;
    this.saveData.energyPacks = packs;
    this.stamina = 100;
    this.staminaShieldTimer = Math.max(this.staminaShieldTimer, 60);
    this.saveData.stamina = 100;
    this.saveData.staminaShieldTimer = Math.ceil(this.staminaShieldTimer);
    this.lastSavedStamina = 100;
    this.lowStaminaWarned = false;

    this.hudState.staminaBonusClaimed = true;
    this.hudState.money = this.saveData.money;
    this.hudState.stamina = 100;
    this.hudState.staminaShieldTimer = Math.ceil(this.staminaShieldTimer);
    this.hudState.energyPacks = { ...packs };
    this.syncVaultInBackground({ action: 'claim_stamina_bonus' });
    this.persistProgress(true);
    soundSystem.playMissionComplete();
    this.showNotification(
      '🎁 Bonus Modal Stamina Diklaim! +150$T, +2x Eliksir Turbo, +1x Penjaga Stamina, +2x Paket Makan!'
    );
    this.emitHUD();
  }

  public useEnergyPack(kind: 'meal' | 'shield' | 'turbo') {
    const packs = this.saveData.energyPacks || { shieldCount: 0, turboCount: 0, mealCount: 0 };
    if (kind === 'meal') {
      if (packs.mealCount <= 0) {
        this.showNotification('Paket Makan kosong! Beli makanan di kedai atau selesaikan 3 job untuk bonus.');
        return;
      }
      packs.mealCount -= 1;
      this.stamina = 100;
      this.lowStaminaWarned = false;
      this.lastSavedStamina = 100;
      this.saveData.stamina = 100;
      this.hudState.stamina = 100;
      this.showNotification('🍱 Paket Makan digunakan! Stamina kembali 100%.');
    } else if (kind === 'shield') {
      if (packs.shieldCount <= 0) {
        this.showNotification('Vitamin Penjaga Stamina kosong!');
        return;
      }
      packs.shieldCount -= 1;
      this.staminaShieldTimer = Math.max(this.staminaShieldTimer, 180);
      this.saveData.staminaShieldTimer = Math.ceil(this.staminaShieldTimer);
      this.hudState.staminaShieldTimer = Math.ceil(this.staminaShieldTimer);
      this.showNotification('🛡️ Penjaga Stamina Aktif (3 menit)! Stamina berkurang 75% lebih lambat.');
    } else if (kind === 'turbo') {
      if (packs.turboCount <= 0) {
        this.showNotification('Eliksir Turbo kosong!');
        return;
      }
      packs.turboCount -= 1;
      this.stamina = Math.min(100, Math.max(this.stamina, 90));
      this.saveData.stamina = Math.round(this.stamina);
      this.turboBoostTimer = Math.max(this.turboBoostTimer, 60);
      this.saveData.turboBoostTimer = Math.ceil(this.turboBoostTimer);
      this.hudState.stamina = Math.round(this.stamina);
      this.hudState.turboBoostTimer = Math.ceil(this.turboBoostTimer);
      this.showNotification('🚀 Mode Turbo Aktif (60 detik)! Jalan +45%, Kendaraan +25%, Kerja Jasa 2x Lebih Cepat!');
    }
    this.saveData.energyPacks = packs;
    this.hudState.energyPacks = { ...packs };
    soundSystem.playBikeBell();
    saveGameData(this.saveData);
    this.emitHUD();
  }

  public buyFreshFish(rarity: FishItem['rarity'], size: FishItem['size'] = 'Sedang') {
    const template = FISH_CATALOG.find((f) => f.rarity === rarity) || FISH_CATALOG[0];
    const baseSell = getFishSizePrice(template.price, size || 'Sedang');
    const buyPrice = Math.max(10, Math.round(baseSell * 1.18));
    if (this.saveData.money < buyPrice) {
      this.showNotification(`Uang tidak cukup untuk membeli ${template.name} (${buyPrice}$T)!`);
      return;
    }
    this.saveData.money -= buyPrice;
    this.hudState.money = this.saveData.money;
    const boughtFish: FishItem = {
      id: `fish_buy_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      name: template.name,
      rarity: template.rarity,
      size: size || 'Sedang',
      price: Math.max(5, Math.round(baseSell * 0.7)),
      color: template.color,
      weight: 1.2,
      isPurchased: true,
    };
    this.saveData.inventory.push(boughtFish);
    this.hudState.inventory = [...this.saveData.inventory];
    this.syncVaultInBackground({ action: 'buy_fish_item', rarity, size: size || 'Sedang' });
    soundSystem.playCashRegister();

    if (
      this.activeCourierJob &&
      this.activeCourierJob.jobKind === 'fresh_fish' &&
      !this.activeCourierJob.pickedUp &&
      this.activeCourierJob.requiredFishRarity === rarity
    ) {
      this.activeCourierJob.pickedUp = true;
      this.hudState.activeCourierJob = { ...this.activeCourierJob };
      soundSystem.playBikeBell();
      this.showNotification(
        `Ikan segar ${template.name} dibeli (-${buyPrice}$T) & siap diantar ke ${this.activeCourierJob.dropoffLabel}!`
      );
    } else {
      this.showNotification(`Membeli ${template.name} [${size}] (-${buyPrice}$T) ke tas.`);
    }
    saveGameData(this.saveData);
    this.emitHUD();
  }

  public buyProperty(kind: PropertyKind) {
    const def = PROPERTY_CATALOG.find((p) => p.kind === kind);
    if (!def) return;
    if (this.saveData.money < def.price) {
      this.showNotification(`Saldo tidak cukup untuk membeli ${def.nameId} (${def.price}$T)!`);
      return;
    }
    const list = Array.isArray(this.saveData.ownedProperties) ? [...this.saveData.ownedProperties] : [];
    if (list.length >= 60) {
      this.showNotification('Batas maksimal kepemilikan 60 properti tercapai.');
      return;
    }
    this.saveData.money -= def.price;
    const prop: OwnedProperty = {
      propertyId: `prop_${kind}_${Date.now()}`,
      kind,
      purchasedAt: new Date().toISOString(),
    };
    list.push(prop);
    this.saveData.ownedProperties = list;
    this.hudState.money = this.saveData.money;
    this.hudState.ownedProperties = [...list];
    this.syncVaultInBackground({ action: 'buy_property', kind });
    this.advanceMission('m_buy_property', 1);
    this.gainXp(55);
    this.persistProgress(true);
    soundSystem.playMissionComplete();
    this.showNotification(
      `🏠 Berhasil membeli ${def.nameId} (-${def.price}$T)! Potensi sewa ${def.rentMin}$T–${def.rentMax}$T/panen.`
    );
    this.emitHUD();
  }

  public collectPropertyRent() {
    const owned = Array.isArray(this.saveData.ownedProperties) ? this.saveData.ownedProperties : [];
    if (owned.length === 0) {
      this.showNotification('Belum punya rumah/apartemen! Beli properti dulu untuk mendapat pemasukan sewa.');
      return;
    }
    const now = Date.now();
    const elapsedMs = now - this.propertyRentLastAtMs;
    if (elapsedMs < 45_000) {
      const wait = Math.ceil((45_000 - elapsedMs) / 1000);
      this.showNotification(`Panen uang sewa properti siap lagi dalam ${wait} detik.`);
      return;
    }
    const marketRoll = 0.85 + Math.random() * 0.4; // 0.85..1.25
    const marketLabel =
      marketRoll >= 1.15 ? 'Ramai Puncak' : marketRoll >= 1.0 ? 'Ramai' : marketRoll >= 0.92 ? 'Normal' : 'Sepi';
    let total = 0;
    const updated = owned.map((p) => {
      const def = PROPERTY_CATALOG.find((d) => d.kind === p.kind);
      if (!def) return p;
      const baseRoll = def.rentMin + Math.floor(Math.random() * (def.rentMax - def.rentMin + 1));
      const varied = Math.max(def.rentMin, Math.min(Math.round(def.rentMax * 1.15), Math.round(baseRoll * marketRoll)));
      total += varied;
      return { ...p, lastRentRoll: varied };
    });
    this.propertyRentLastAtMs = now;
    this.saveData.ownedProperties = updated;
    this.saveData.money += total;
    this.lastRentSummary = {
      total,
      marketLabel,
      collectedAtMs: now,
      count: updated.length,
    };
    this.hudState.ownedProperties = [...updated];
    this.hudState.money = this.saveData.money;
    this.hudState.propertyRentCooldownSec = 45;
    this.hudState.lastRentSummary = { ...this.lastRentSummary };
    this.syncVaultInBackground({ action: 'collect_property_rent' });
    this.gainXp(25);
    this.persistProgress(true);
    soundSystem.playCashRegister();
    this.showNotification(`💰 Sewa ${updated.length} Properti Terkumpul: +${total}$T (Pasar: ${marketLabel})!`);
    this.emitHUD();
  }

  public toggleTrainSpeedBoost() {
    if (!this.inTrain) return;
    this.trainSpeedBoost = !this.trainSpeedBoost;
    this.hudState.trainSpeedBoost = this.trainSpeedBoost;
    this.showNotification(this.trainSpeedBoost ? 'Kereta Mode Ekspres (Cepat)!' : 'Kereta Mode Wisata Santai.');
    this.emitHUD();
  }

  public toggleExpressTrainSpeedBoost() {
    if (!this.inExpressTrain) return;
    this.expressTrainSpeedBoost = !this.expressTrainSpeedBoost;
    this.hudState.expressTrainSpeedBoost = this.expressTrainSpeedBoost;
    this.showNotification(
      this.expressTrainSpeedBoost
        ? 'Kereta Cepat Metropolitan: Mode Turbo (245 KM/H)!'
        : 'Kereta Cepat Metropolitan: Mode Jelajah.'
    );
    this.emitHUD();
  }

  public toggleCableCarSpeedBoost() {
    if (!this.inCableCar) return;
    this.cableCarSpeedBoost = !this.cableCarSpeedBoost;
    this.hudState.cableCarSpeedBoost = this.cableCarSpeedBoost;
    this.showNotification(
      this.cableCarSpeedBoost ? 'Monorel / KRL Gantung Mode Ekspres!' : 'Monorel / KRL Gantung Mode Reguler.'
    );
    this.emitHUD();
  }

  private getPopulationFraction(): number {
    const base = THREE.MathUtils.clamp((this.saveData.settings.populationDensity ?? 60) / 100, 0, 1);
    return this.isMobileDevice ? base * 0.78 : base;
  }

  private applyPopulationAndChunkVisibility() {
    if (!this.world?.chunkManager) return;
    const cm = this.world.chunkManager;
    const popFraction = this.getPopulationFraction();

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.isNpcTraffic) continue;
      if (v === this.activeVehicle || v.awaitingAutoReturn) {
        v.group.visible = true;
        continue;
      }
      const meta = this.parkedAmbientMeta.get(v);
      const allowedByPop = !meta?.isOuter || meta.popRank < popFraction;
      v.group.visible = allowedByPop && cm.isCoordInActiveChunk(v.group.position.x, v.group.position.z, 0);
    }

    for (let i = 0; i < this.pedestrians.length; i++) {
      const ped = this.pedestrians[i];
      const allowedByPop = (ped.popRank ?? 0) < popFraction;
      const allowedActive = !ped.isDynamicOuter || Boolean(ped.active);
      ped.rig.root.visible = allowedByPop && allowedActive && cm.isCoordInActiveChunk(ped.x, ped.z, 0);
    }

    for (let i = 0; i < this.npcCars.length; i++) {
      const car = this.npcCars[i];
      if (car.vehicle === this.activeVehicle) {
        car.vehicle.group.visible = true;
        continue;
      }
      const allowedByPop = (car.popRank ?? 0) < popFraction;
      car.vehicle.group.visible =
        allowedByPop && cm.isCoordInActiveChunk(car.vehicle.group.position.x, car.vehicle.group.position.z, 0);
    }

    for (let i = 0; i < this.petAnimals.length; i++) {
      const pet = this.petAnimals[i];
      pet.mesh.group.visible =
        pet.popRank < popFraction && cm.isCoordInActiveChunk(pet.x, pet.z, 0);
    }

    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      b.mesh.group.visible =
        b.popRank < popFraction && cm.isCoordInActiveChunk(b.mesh.group.position.x, b.mesh.group.position.z, 1);
    }
  }

  private applyGraphicsQuality(quality: 'low' | 'medium' | 'high') {
    setWaterGraphicsQuality(quality);
    if (this.world?.chunkManager) {
      this.world.chunkManager.setGraphicsQuality(quality);
    }

    const isMobile = this.isMobileDevice;
    if (!this.isSoftwareGl && this.renderer) {
      this.renderer.shadowMap.enabled = quality !== 'low';
      this.renderer.shadowMap.needsUpdate = true;
      if (this.studioKeyLight) {
        this.studioKeyLight.castShadow = !this.isSoftwareGl && quality !== 'low';
      }
      this.shadowUpdateInterval = isMobile ? (quality === 'high' ? 3 : 4) : quality === 'high' ? 2 : 3;
      const maxDpr =
        quality === 'low'
          ? isMobile
            ? 0.78
            : 1.0
          : quality === 'medium'
            ? isMobile
              ? 0.98
              : 1.25
            : isMobile
              ? 1.15
              : 1.65;
      this.currentPixelRatio = Math.min(window.devicePixelRatio || 1, maxDpr);
      this.renderer.setPixelRatio(this.currentPixelRatio);
    }

    // Scale draw distance & atmospheric fog cleanly by quality tier
    this.baseFogDensity =
      quality === 'low'
        ? isMobile
          ? 0.0072
          : 0.0058
        : quality === 'medium'
          ? isMobile
            ? 0.0054
            : 0.0044
          : isMobile
            ? 0.0044
            : 0.0035;
    if (this.camera) {
      this.camera.far =
        quality === 'low'
          ? isMobile
            ? 145
            : 195
          : quality === 'medium'
            ? isMobile
              ? 185
              : 265
            : isMobile
              ? 225
              : 320;
      this.camera.updateProjectionMatrix();
    }

    // Scale weather & blossom particle counts via setDrawRange (zero buffer reallocations)
    const particleScale = quality === 'low' ? 0.35 : quality === 'medium' ? 0.7 : 1.0;
    if (this.rainLines?.geometry) {
      this.rainLines.geometry.setDrawRange(0, Math.floor(this.rainCount * particleScale) * 2);
    }
    if (this.snowPoints?.geometry) {
      this.snowPoints.geometry.setDrawRange(0, Math.floor(this.snowCount * particleScale));
    }
    if (this.sakuraPoints?.geometry) {
      this.sakuraPoints.geometry.setDrawRange(0, Math.floor(this.sakuraCount * particleScale));
    }
    updateStreetLampGlowEffects(this.lastNightFactor, quality);
    this.applyPopulationAndChunkVisibility();
  }

  public updateSettings(partial: Partial<SaveData['settings']>) {
    this.saveData.settings = { ...this.saveData.settings, ...partial };
    soundSystem.setEnabled(this.saveData.settings.soundEnabled);
    soundSystem.setVehicleVolume(this.saveData.settings.vehicleVolume ?? 0.5);
    if (partial.username !== undefined) {
      const cleanName = partial.username.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 24);
      if (cleanName) {
        this.localPlayerName = cleanName;
        this.ensureLocalLabelSprite();
        this.lastLocalLabelKey = '';
        this.drawLocalLabel();
      }
    }
    if (partial.language) {
      setWorldSignLanguage(partial.language);
      this.hudState.language = partial.language;
    }
    if (partial.graphicsQuality !== undefined) {
      this.applyGraphicsQuality(this.saveData.settings.graphicsQuality);
    } else if (partial.populationDensity !== undefined) {
      this.applyPopulationAndChunkVisibility();
    }
    this.persistProgress(partial.username !== undefined);
    if (partial.username !== undefined) {
      this.forcePresencePublish();
    }
    this.emitHUD();
  }

  public resetAllProgress() {
    if (this.ridingDriverUid) this.exitPassengerRide();
    this.saveData = resetGameData();
    soundSystem.setEnabled(this.saveData.settings.soundEnabled);
    soundSystem.setVehicleVolume(this.saveData.settings.vehicleVolume ?? 0.5);
    setWorldSignLanguage(this.saveData.settings.language);
    this.hudState.language = this.saveData.settings.language;
    this.applyGraphicsQuality(this.saveData.settings.graphicsQuality);
    this.missions = hydrateMissions(this.saveData);
    this.activeCourierJob = null;
    this.pendingJobOffer = null;
    this.activeServiceTask = null;
    this.timedRushMission = null;
    this.serviceJobActive = false;
    this.stamina = 100;
    this.staminaShieldTimer = 0;
    this.turboBoostTimer = 0;
    this.lastSavedStamina = 100;
    this.lowStaminaWarned = false;
    this.hudState.money = this.saveData.money;
    this.hudState.stamina = 100;
    this.hudState.staminaShieldTimer = 0;
    this.hudState.turboBoostTimer = 0;
    this.hudState.energyPacks = { shieldCount: 0, turboCount: 0, mealCount: 0 };
    this.hudState.staminaBonusClaimed = false;
    this.hudState.jobStreak = 0;
    this.hudState.purchasedShopTags = [];
    this.hudState.ownedProperties = [];
    this.hudState.lastRentSummary = null;
    this.hudState.inventory = this.saveData.inventory;
    this.hudState.ownedVehicles = this.saveData.ownedVehicles;
    this.hudState.character = { ...this.saveData.character };
    this.hudState.characterConfig = cloneStudioCharacterConfig(this.saveData.characterConfig);
    this.rebuildPlayerRig();
    this.hudState.missions = this.missions;
    this.hudState.missionsActive = this.saveData.missionsActive;
    this.hudState.courierJobActive = this.saveData.courierJobActive;
    this.hudState.serviceJobActive = false;
    this.hudState.activeCourierJob = null;
    this.hudState.pendingJobOffer = null;
    this.hudState.activeServiceTask = null;
    this.hudState.timedRushMission = null;
    this.hudState.activeMission = this.saveData.missionsActive ? this.getFirstIncompleteMission() : null;
    this.hudState.activeMissionTimeLeft = null;
    this.hudState.hasDeliveryPackage = false;
    this.showNotification(
      this.saveData.settings.language === 'en'
        ? 'Game progress has been reset.'
        : 'Data permainan berhasil direset ke awal.'
    );
    this.emitHUD();
  }

  public buyOrSpawnVehicle(type: VehicleType) {
    const spec = VEHICLE_SPECS[type];
    const owned = this.saveData.ownedVehicles.includes(type) || spec.price === 0;
    if (!owned) {
      if (this.saveData.money < spec.price) {
        this.showNotification(`Uang tidak cukup! Butuh ${spec.price}$T`);
        return;
      }
      this.saveData.money -= spec.price;
      this.saveData = unlockVehicleInSave(this.saveData, type);
      this.syncVaultInBackground({ action: 'buy_vehicle', vehicleType: type });
      soundSystem.playCashRegister();
    } else if (!this.saveData.ownedVehicles.includes(type)) {
      this.saveData = unlockVehicleInSave(this.saveData, type);
    }

    const targetWorldRoot = this.worldMode === 'personal_city' ? this.personalCityRoot : this.adventureRoot;
    let v = this.vehicles.find((veh) => veh.type === type && !veh.isNpcTraffic);
    if (!v) {
      v = createVehicleMesh(type, spec.color, 'custom', { hasNpcRider: false });
      targetWorldRoot.add(v.group);
      this.vehicles.push(v);
    } else if (v !== this.activeVehicle && v.group.parent !== targetWorldRoot) {
      targetWorldRoot.add(v.group);
    }

    const px = this.activeVehicle ? this.activeVehicle.group.position.x : this.playerPos.x;
    const pz = this.activeVehicle ? this.activeVehicle.group.position.z : this.playerPos.z;
    const isWaterCraft = type === 'jetski' || type === 'boat';
    let spawnX = px + 4.5;
    let spawnZ = pz + 2.5;
    if (isWaterCraft && this.worldMode === 'adventure_city') {
      let foundWater = false;
      for (const rad of [3, 5.5, 9, 14, 22, 34]) {
        for (let a = 0; a < 16; a++) {
          const ang = (a / 16) * Math.PI * 2;
          const tx = px + Math.cos(ang) * rad;
          const tz = pz + Math.sin(ang) * rad;
          if (getWaterSurfaceAndDepth(tx, tz).inWater && !this.checkCollision(tx, tz, 1.4)) {
            spawnX = tx;
            spawnZ = tz;
            foundWater = true;
            break;
          }
        }
        if (foundWater) break;
      }
      if (!foundWater) {
        if (pz > 235) {
          spawnX = 22.0;
          spawnZ = 342.2;
        } else if (px > 55 && pz < 70 && pz > -20) {
          spawnX = 76.5;
          spawnZ = 16.2;
        } else {
          spawnX = THREE.MathUtils.clamp(px, -85, 85);
          if (Math.abs(spawnX) < 16) spawnX = 29.5;
          spawnZ = 127.8;
        }
      }
    } else if (type === 'helicopter' && this.worldMode === 'adventure_city') {
      const clearHeliSpot = this.findClearParkedSpot(px, pz, this.playerYaw, 3.8, v, false);
      if (clearHeliSpot) {
        spawnX = clearHeliSpot.x;
        spawnZ = clearHeliSpot.z;
      } else {
        // Fallback cleanly to Helipad Kota Utama
        spawnX = -86;
        spawnZ = 62;
      }
    } else if (!isWaterCraft && this.worldMode === 'adventure_city') {
      const checkRad = Math.max(v.halfWidth, v.halfLength * 0.72) + 0.45;
      const lawnSpot =
        this.findClearParkedSpot(px, pz, this.playerYaw, checkRad, v, true) ??
        this.findClearParkedSpot(px, pz, this.playerYaw, checkRad, v, false);
      if (lawnSpot) {
        spawnX = lawnSpot.x;
        spawnZ = lawnSpot.z;
      }
    }
    v.group.visible = true;
    v.group.position.set(spawnX, isWaterCraft ? 0.04 : this.getActiveGroundHeight(spawnX, spawnZ), spawnZ);
    v.bodyGroup.rotation.set(0, 0, 0);
    v.speed = 0;
    v.verticalSpeed = 0;
    v.fuel = 100;
    v.health = 100;

    this.hudState.money = this.saveData.money;
    this.hudState.ownedVehicles = [...this.saveData.ownedVehicles];
    this.hudState.activeModal = 'none';
    this.persistProgress(true);
    this.showNotification(
      type === 'helicopter' && spawnX === -86 && spawnZ === 62
        ? `${spec.name} siap di Helipad Kota Utama (-86, 62)!`
        : `${spec.name} siap dikendarai di dekatmu!`
    );
    this.emitHUD();
  }

  private formatZoneOptionLabel(zone: InteractZone, isEn: boolean): string {
    const cleanHead = zone.label.split(' - ')[0].trim();
    switch (zone.type) {
      case 'elevator':
        return isEn ? `Use Elevator (${cleanHead.replace(/^Lift\s+/i, '')})` : `Naik ${cleanHead}`;
      case 'bed':
        if (/tenda/i.test(zone.label)) {
          return isEn ? 'Sleep in Camping Tent (Until Morning)' : 'Tidur di Tenda Kemah';
        }
        return isEn ? 'Sleep in Bed (Until Morning)' : 'Tidur di Tempat Tidur';
      case 'retail_shop':
        return isEn ? `Shop at ${cleanHead}` : `Belanja di ${cleanHead}`;
      case 'fish_market':
        return isEn ? `Sell Fish (${cleanHead})` : `Buka ${cleanHead}`;
      case 'gas_station':
        return isEn ? 'Refuel Vehicle (25$T)' : 'Isi Bensin (25$T)';
      case 'workshop':
        return isEn ? 'Repair Vehicle (30$T)' : 'Perbaiki Kendaraan (30$T)';
      case 'car_shop':
        return isEn ? 'Open Car Showroom' : 'Buka Showroom Mobil';
      case 'bus_stop':
      case 'bus_terminal':
        return isEn ? `Board City Bus (${TRANSIT_FARES.bus}$T)` : `Naik Bus Kota (${TRANSIT_FARES.bus}$T)`;
      case 'train_station':
        return isEn ? `Board City Train (${TRANSIT_FARES.train}$T)` : `Naik Kereta Wisata (${TRANSIT_FARES.train}$T)`;
      case 'express_train_station':
        return isEn
          ? `Board Metro Express Bullet Train (${TRANSIT_FARES.train}$T)`
          : `Naik Kereta Cepat Metropolitan (${TRANSIT_FARES.train}$T)`;
      case 'cable_car_station':
        return isEn ? `Board Sky Monorail (${TRANSIT_FARES.cable_car}$T)` : `Naik KRL Gantung (${TRANSIT_FARES.cable_car}$T)`;
      case 'park_bench':
        if (/batang kayu|api unggun/i.test(zone.label)) {
          return isEn ? 'Sit on Campfire Log' : 'Duduk di Batang Kayu';
        }
        if (/halte|terminal|bus/i.test(zone.label)) {
          return isEn ? 'Sit at Bus Stop Bench' : 'Duduk di Bangku Halte';
        }
        if (/stasiun|krl|monorel/i.test(zone.label)) {
          return isEn ? 'Sit on Station Bench' : 'Duduk di Bangku Stasiun';
        }
        return isEn ? 'Sit on Park Bench' : 'Duduk di Bangku Taman';
      case 'ferris_wheel':
        return isEn ? `Ride Ferris Wheel (${TRANSIT_FARES.park_ride}$T)` : `Naik Bianglala (${TRANSIT_FARES.park_ride}$T)`;
      case 'carousel':
        return isEn ? `Ride Carousel (${TRANSIT_FARES.park_ride}$T)` : `Naik Komidi Putar (${TRANSIT_FARES.park_ride}$T)`;
      case 'swing':
        return isEn ? `Ride Park Swing (${TRANSIT_FARES.park_ride}$T)` : `Naik Ayunan Taman (${TRANSIT_FARES.park_ride}$T)`;
      case 'pirate_ship':
        return isEn ? `Ride Pirate Ship (${TRANSIT_FARES.park_ride}$T)` : `Naik Kapal Kora-Kora (${TRANSIT_FARES.park_ride}$T)`;
      case 'giant_slide':
        return isEn ? 'Slide Down Giant Spiral Slide (Free)' : 'Meluncur di Perosotan Raksasa (Gratis)';
      case 'skateboard_rack':
        return isEn ? 'Borrow Free Skateboard' : 'Pinjam Skateboard Gratis';
      case 'halfpipe_ramp':
        return isEn ? 'Drop Into U-Ramp Half-Pipe (Free)' : 'Main Half-Pipe Leter U (Gratis)';
      case 'delivery_pickup':
        return isEn ? 'Pick Up Delivery Package' : 'Ambil Paket Pengantaran';
      case 'delivery_dropoff':
        return isEn ? 'Deliver Package' : 'Serahkan Paket';
      case 'fishing':
        return isEn ? 'Start Fishing (F)' : 'Mulai Memancing (F)';
      case 'warehouse':
        return isEn ? `Harvest Warehouse (${cleanHead})` : `Gudang Hasil Tani (${cleanHead})`;
      case 'farm_plantation':
        return isEn ? `Plantation (${cleanHead})` : `Area Perkebunan (${cleanHead})`;
      case 'valley_tunnel':
        return isEn ? 'Enter Dark Valley Tunnel (Choose City)' : 'Masuk Terowongan Lembah Gelap (Pilih Kota)';
      default:
        return cleanHead || zone.label;
    }
  }

  private collectNearbyInteractions(): Array<NearbyInteractionOption & { execute: () => void }> {
    const isEn = (this.saveData.settings.language ?? 'id') === 'en';
    const actorPos = this.activeVehicle ? this.activeVehicle.group.position : this.playerPos;
    const actorY = this.activeVehicle ? this.activeVehicle.group.position.y : this.playerPos.y;
    const options: Array<NearbyInteractionOption & { execute: () => void }> = [];

    // 1. Active Courier / Driver / Food / Fish / House Service Pickup, Work or Dropoff
    if (this.activeCourierJob && !this.activeServiceTask) {
      const job = this.activeCourierJob;
      const isService = job.jobKind === 'clean_house' || job.jobKind === 'repair_house';
      const target = job.pickedUp ? job.dropoffPos : job.pickupPos;
      const dist = Math.hypot(actorPos.x - target.x, actorPos.z - target.z);

      if (isService && dist <= 13) {
        options.push({
          id: 'service_action',
          label:
            job.jobKind === 'clean_house'
              ? isEn
                ? `Start Cleaning House (${job.pickupLabel})`
                : `Mulai Bersihkan Rumah (${job.pickupLabel})`
              : isEn
                ? `Start Repairing House (${job.pickupLabel})`
                : `Mulai Perbaiki Rumah (${job.pickupLabel})`,
          kind: 'service',
          distance: dist,
          execute: () => this.startServiceWork(job),
        });
      } else if (!isService && dist <= 13) {
        let canDeliverOrPick = true;
        let actionLabel = job.pickedUp
          ? isEn
            ? `Deliver Order to ${job.dropoffLabel} (+${job.reward}$T)`
            : `Serahkan Pesanan ke ${job.dropoffLabel} (+${job.reward}$T)`
          : isEn
            ? `Pick Up Cargo at ${job.pickupLabel}`
            : `Ambil Muatan di ${job.pickupLabel}`;

        if (!job.pickedUp && (job.jobKind === 'food_shop' || job.jobKind === 'farm_supply')) {
          const tags = Array.isArray(this.saveData.purchasedShopTags) ? this.saveData.purchasedShopTags : [];
          if (job.requiredItemTag && tags.includes(job.requiredItemTag)) {
            actionLabel = `Siapkan ${job.requiredItemName} dari Tas`;
          } else {
            canDeliverOrPick = false;
          }
        } else if (!job.pickedUp && job.jobKind === 'fresh_fish') {
          const hasFish = this.saveData.inventory.some((f) => f.rarity === job.requiredFishRarity);
          if (hasFish) {
            actionLabel = `Kemas ${job.requiredFishName} untuk Diantar`;
          } else {
            canDeliverOrPick = false;
          }
        }

        if (canDeliverOrPick) {
          options.push({
            id: 'courier_action',
            label: actionLabel,
            kind: 'courier',
            distance: dist,
            execute: () => {
              if (!this.activeCourierJob) return;
              if (!this.activeCourierJob.pickedUp) {
                if (
                  (this.activeCourierJob.jobKind === 'food_shop' || this.activeCourierJob.jobKind === 'farm_supply') &&
                  this.activeCourierJob.requiredItemTag
                ) {
                  const tags = Array.isArray(this.saveData.purchasedShopTags)
                    ? [...this.saveData.purchasedShopTags]
                    : [];
                  const idx = tags.indexOf(this.activeCourierJob.requiredItemTag);
                  if (idx !== -1) tags.splice(idx, 1);
                  this.saveData.purchasedShopTags = tags;
                  this.hudState.purchasedShopTags = [...tags];
                }
                this.activeCourierJob.pickedUp = true;
                this.hudState.activeCourierJob = { ...this.activeCourierJob };
                soundSystem.playCashRegister();
                this.showNotification(`Siap diantar! Menuju ke ${this.activeCourierJob.dropoffLabel}.`);
              } else {
                const completedJob = this.activeCourierJob;
                if (completedJob.jobKind === 'fresh_fish' && completedJob.requiredFishRarity) {
                  const fishIdx = this.saveData.inventory.findIndex(
                    (f) => f.rarity === completedJob.requiredFishRarity
                  );
                  if (fishIdx !== -1) {
                    this.saveData.inventory.splice(fishIdx, 1);
                    this.hudState.inventory = [...this.saveData.inventory];
                  }
                }
                const reward = completedJob.reward;
                this.saveData.money += reward;
                const nextStreak = (this.saveData.jobStreak ?? 0) + 1;
                this.saveData.jobStreak = nextStreak;
                let streakNote = '';
                if (nextStreak % 3 === 0) {
                  const packs = this.saveData.energyPacks || { shieldCount: 0, turboCount: 0, mealCount: 0 };
                  packs.mealCount += 1;
                  this.saveData.energyPacks = packs;
                  this.hudState.energyPacks = { ...packs };
                  streakNote = ' · 🔥 Streak x3: +1 Paket Makan Stamina!';
                }
                this.hudState.jobStreak = nextStreak;
                this.hudState.money = this.saveData.money;
                this.syncVaultInBackground({ action: 'claim_courier_reward', amount: reward });
                this.gainXp(completedJob.xpReward ?? 25);
                this.completeTutorialStep('work');
                this.completeTutorialStep('earn');
                saveGameData(this.saveData);
                soundSystem.playMissionComplete();
                this.showNotification(`Pengantaran Selesai! Bayaran +${reward}$T${streakNote}`);
                this.activeCourierJob = null;
                this.hudState.activeCourierJob = null;
                if (this.saveData.courierJobActive) {
                  this.assignNextCourierJob(true);
                }
              }
              this.emitHUD();
            },
          });
        }
      }
    }

    // Track bed positions so we never show duplicate bed entries from both interior metadata & zone_bed_*
    const addedBedCoords: Array<{ x: number; z: number }> = [];

    if (!this.activeVehicle) {
      // 2. Nearby Beds inside Core or Procedural houses/buildings
      const nearBed = this.findNearbyBed(this.playerPos.x, this.playerPos.z);
      if (nearBed) {
        const dBed = Math.hypot(this.playerPos.x - nearBed.x, this.playerPos.z - nearBed.z);
        addedBedCoords.push({ x: nearBed.x, z: nearBed.z });
        options.push({
          id: `bed_${Math.round(nearBed.x)}_${Math.round(nearBed.z)}`,
          label: isEn ? `Sleep in Bed (${nearBed.name})` : `Tidur di Tempat Tidur (${nearBed.name})`,
          kind: 'bed',
          distance: dBed,
          execute: () => this.trySleepInBed(),
        });
      }

      // 3. Nearby moving train directly on tracks
      const rw = this.world.railway;
      const distToTrain = Math.hypot(this.playerPos.x - rw.trainX, this.playerPos.z - rw.trainZ);
      if (distToTrain < 16) {
        options.push({
          id: 'board_moving_train',
          label: isEn ? `Board City Train (${TRANSIT_FARES.train}$T)` : `Naik Kereta Wisata (${TRANSIT_FARES.train}$T)`,
          kind: 'train',
          distance: distToTrain,
          execute: () => this.boardTrain(),
        });
      }

      // 3b. Nearby moving Metropolitan Express bullet train directly on platform/tracks
      const exRw = this.world.expressRailway;
      const distToExpress = Math.hypot(this.playerPos.x - exRw.trainX, this.playerPos.z - exRw.trainZ);
      if (distToExpress < 18 && Math.abs(this.playerPos.y - exRw.trainY) < 4.0) {
        options.push({
          id: 'board_moving_express_train',
          label: isEn
            ? `Board Metro Express Bullet Train (${TRANSIT_FARES.train}$T)`
            : `Naik Kereta Cepat Metropolitan (${TRANSIT_FARES.train}$T)`,
          kind: 'train',
          distance: distToExpress,
          execute: () => this.boardExpressTrain(),
        });
      }
    }

    // 4. All active interactive zones within range (Elevators, Beds, Shops, Stations, Bus Stops, Rides, Benches, Gas, Workshop, Dark Valley Tunnel...)
    const zones = this.getActiveInteractZones();
    let nearFishingZone: { zone: InteractZone; dist: number } | null = null;
    for (let i = 0; i < zones.length; i++) {
      const zItem = zones[i];
      if (zItem.y !== undefined && Math.abs(zItem.y - actorY) > 2.6) continue;
      const d = Math.hypot(zItem.x - actorPos.x, zItem.z - actorPos.z);
      if (d > zItem.radius) continue;

      if (zItem.type === 'fishing') {
        if (!nearFishingZone || d < nearFishingZone.dist) {
          nearFishingZone = { zone: zItem, dist: d };
        }
        continue;
      }

      if (
        this.activeVehicle &&
        (zItem.type === 'bus_stop' ||
          zItem.type === 'bus_terminal' ||
          zItem.type === 'retail_shop' ||
          zItem.type === 'park_bench' ||
          zItem.type === 'elevator' ||
          zItem.type === 'bed' ||
          zItem.type === 'ferris_wheel' ||
          zItem.type === 'carousel' ||
          zItem.type === 'swing' ||
          zItem.type === 'pirate_ship' ||
          zItem.type === 'giant_slide' ||
          zItem.type === 'skateboard_rack' ||
          (zItem.type === 'halfpipe_ramp' && this.activeVehicle.type !== 'skateboard'))
      ) {
        continue;
      }

      if (zItem.type === 'bed') {
        const dup = addedBedCoords.some((b) => Math.hypot(b.x - zItem.x, b.z - zItem.z) < 3.0);
        if (dup) continue;
        addedBedCoords.push({ x: zItem.x, z: zItem.z });
      }

      if (zItem.type === 'train_station' && options.some((o) => o.id === 'board_moving_train')) {
        continue;
      }
      if (
        zItem.type === 'express_train_station' &&
        options.some((o) => o.id === 'board_moving_express_train')
      ) {
        continue;
      }

      options.push({
        id: `zone_${zItem.id}`,
        label: this.formatZoneOptionLabel(zItem, isEn),
        kind: zItem.type === 'elevator' ? 'elevator' : zItem.type === 'bed' ? 'bed' : 'zone',
        distance: d,
        execute: () => this.handleZoneInteraction(zItem),
      });
    }

    // 5. Disembark passenger ride OR Exit current vehicle OR Enter nearby vehicles / remote bonceng
    if (this.ridingDriverUid) {
      options.push({
        id: 'exit_passenger_ride',
        label: isEn
          ? `Get Off ${this.hudState.activeVehicleName}`
          : `Turun dari Boncengan (${this.ridingDriverName})`,
        kind: 'vehicle',
        distance: 0.1,
        execute: () => this.exitPassengerRide(),
      });
    } else if (this.activeVehicle) {
      const av = this.activeVehicle;
      options.push({
        id: 'exit_vehicle',
        label: isEn ? `Exit ${av.name}` : `Keluar dari ${av.name}`,
        kind: 'vehicle',
        distance: 0.1,
        execute: () => this.exitVehicle(),
      });
    } else {
      // 5a. Nearby remote multiplayer drivers accepting passengers (first-aboard drives, others bonceng!)
      const localCityId = this.activePersonalCity?.cityId || '';
      const remoteHosts: Array<{ actor: RemotePlayerActor; dist: number; maxP: number; occ: number }> = [];
      for (const actor of this.remotePlayers.values()) {
        const sameWorld =
          actor.worldMode === this.worldMode &&
          (this.worldMode === 'adventure_city' || actor.cityId === localCityId);
        if (!sameWorld || !actor.vehicleType || !actor.vehicleMesh || actor.passengerOfUid) continue;
        const maxP = getVehicleMaxPassengers(actor.vehicleType);
        if (maxP <= 0) continue;
        const d = Math.hypot(actor.currentPos.x - this.playerPos.x, actor.currentPos.z - this.playerPos.z);
        if (d < 6.5) {
          const { count } = this.getPassengerSeatsOnDriver(actor.uid, maxP);
          remoteHosts.push({ actor, dist: d, maxP, occ: count });
        }
      }
      remoteHosts.sort((a, b) => a.dist - b.dist);
      for (let i = 0; i < Math.min(2, remoteHosts.length); i++) {
        const { actor, dist, maxP, occ } = remoteHosts[i];
        const vName = VEHICLE_SPECS[actor.vehicleType!]?.name || actor.vehicleType!;
        const isFull = occ >= maxP;
        options.push({
          id: `bonceng_${actor.uid}`,
          label: isFull
            ? `${vName} (${actor.displayName}) Penuh (${occ + 1}/${maxP + 1})`
            : isEn
            ? `Hop on ${vName} w/ ${actor.displayName} (${occ + 1}/${maxP + 1})`
            : `Bonceng ${actor.displayName} (${vName} · ${occ + 1}/${maxP + 1})`,
          kind: 'vehicle',
          distance: dist,
          execute: () => this.enterRemotePassenger(actor),
        });
      }

      // 5b. Nearby unoccupied parked vehicles (drive/control)
      const nearCars: Array<{ v: VehicleInstance; dist: number }> = [];
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (!this.isVehicleInActiveWorld(v)) continue;
        const d = Math.hypot(v.group.position.x - this.playerPos.x, v.group.position.z - this.playerPos.z);
        const reach =
          v.type === 'helicopter' ? 6.8 : v.type === 'boat' || v.type === 'jetski' ? 6.4 : 4.9;
        if (d < reach) {
          nearCars.push({ v, dist: d });
        }
      }
      nearCars.sort((a, b) => a.dist - b.dist);
      for (let i = 0; i < Math.min(2, nearCars.length); i++) {
        const { v, dist } = nearCars[i];
        const spec = VEHICLE_SPECS[v.type];
        const needsPurchase = v.type === 'helicopter' && spec.price > 0 && !this.saveData.ownedVehicles.includes(v.type);
        const maxP = getVehicleMaxPassengers(v.type);
        const capTag = maxP > 0 ? ` (1+${maxP})` : '';
        const vLabel = needsPurchase
          ? isEn
            ? `Buy & Drive ${v.name} (${spec.price}$T)`
            : `Beli & Naik ${v.name} (${spec.price}$T)`
          : v.type === 'helicopter'
          ? isEn
            ? `Fly ${v.name}`
            : `Terbangkan ${v.name}`
          : v.hasOpenCabin && v.hasNpcRider
          ? isEn
            ? `Ride Pillion on ${v.name}`
            : `Bonceng ${v.name}`
          : v.hasOpenCabin
          ? isEn
            ? `Ride ${v.name}${capTag}`
            : `Naik ${v.name}${capTag}`
          : isEn
          ? `Drive ${v.name}${capTag}`
          : `Mengemudi ${v.name}${capTag}`;
        options.push({
          id: `veh_${v.group.id}`,
          label: vLabel,
          kind: 'vehicle',
          distance: dist,
          execute: () => this.enterVehicle(v),
        });
      }
    }

    // 6. Include fishing zone only if no other interactable is available
    if (options.length === 0 && nearFishingZone) {
      const fz = nearFishingZone.zone;
      options.push({
        id: `zone_${fz.id}`,
        label: this.formatZoneOptionLabel(fz, isEn),
        kind: 'fishing',
        distance: nearFishingZone.dist,
        execute: () => this.triggerFishingAction(),
      });
    }

    // Sort by closest distance first and cap to MAX 3 nearest items!
    options.sort((a, b) => a.distance - b.distance);
    return options.slice(0, 3);
  }

  public closeInteractionMenu() {
    if (!this.hudState.interactionMenuOpen) return;
    this.hudState.interactionMenuOpen = false;
    this.emitHUD();
  }

  public executeNearbyInteraction(id: string) {
    const match = this.cachedNearbyActions.find((o) => o.id === id) ?? this.collectNearbyInteractions().find((o) => o.id === id);
    this.hudState.interactionMenuOpen = false;
    if (match) {
      match.execute();
    }
    this.emitHUD();
  }

  public triggerPrimaryInteract() {
    if (!this.hudState.started || this.hudState.paused || this.sleepTimer > 0) return;

    // 0. Stand up if sitting on a Sakura Park bench
    if (this.sittingBench) {
      this.hudState.interactionMenuOpen = false;
      this.standUpFromBench();
      return;
    }

    // 0b. If currently riding as multiplayer passenger, train, suspended monorail, or park ride, disembark cleanly!
    if (this.ridingDriverUid) {
      this.hudState.interactionMenuOpen = false;
      this.exitPassengerRide();
      return;
    }
    if (this.inTrain) {
      this.hudState.interactionMenuOpen = false;
      this.exitTrain();
      return;
    }
    if (this.inExpressTrain) {
      this.hudState.interactionMenuOpen = false;
      this.exitExpressTrain();
      return;
    }
    if (this.inCableCar) {
      this.hudState.interactionMenuOpen = false;
      this.exitCableCar();
      return;
    }
    if (this.inFerrisWheel || this.activeParkRide) {
      this.hudState.interactionMenuOpen = false;
      this.exitParkRide();
      return;
    }

    // 1. Fishing interaction guard (biting requires holding Pull / F!)
    if (this.hudState.fishingState === 'biting') {
      this.hudState.interactionMenuOpen = false;
      this.showNotification('Tahan tombol TARIK (atau tahan F) untuk melawan tarikan ikan!');
      return;
    }
    if (this.hudState.fishingState !== 'idle') {
      this.hudState.interactionMenuOpen = false;
      this.cancelFishing();
      return;
    }

    // 2. Collect up to 3 closest interactive options around player
    const options = this.collectNearbyInteractions();
    this.cachedNearbyActions = options;
    this.hudState.nearbyInteractions = options.map(({ id, label, kind, distance }) => ({ id, label, kind, distance }));

    if (options.length === 0) {
      this.hudState.interactionMenuOpen = false;
      this.emitHUD();
      return;
    }

    if (options.length === 1) {
      this.hudState.interactionMenuOpen = false;
      options[0].execute();
      return;
    }

    // Multiple interactables nearby (2..3 closest) -> toggle dropdown chooser!
    this.hudState.interactionMenuOpen = !this.hudState.interactionMenuOpen;
    this.emitHUD();
  }

  private findNearbyBed(px: number, pz: number, py = this.playerPos.y): { name: string; x: number; z: number } | null {
    const interiors = this.getActiveInteriors();
    for (let i = 0; i < interiors.length; i++) {
      const room = interiors[i];
      if (room.bedX !== undefined && room.bedZ !== undefined) {
        const bedY = room.bedY ?? room.floorY ?? 0;
        if (Math.abs(py - bedY) <= 2.4 && Math.hypot(px - room.bedX, pz - room.bedZ) <= 3.8) {
          return { name: room.name, x: room.bedX, z: room.bedZ };
        }
      }
    }
    return null;
  }

  private trySleepInBed() {
    if (this.sleepTimer > 0) return;
    const hour = this.hudState.timeOfDay;
    const isNight = hour >= 18.0 || hour < 6.0;
    if (!isNight) {
      this.showNotification('Masih siang hari! Tempat tidur bisa dipakai saat malam (18:00 - 06:00) agar langsung pagi.');
      return;
    }
    this.cancelFishing();
    this.sleepTimer = 1.45;
    this.hudState.sleepingOverlay = true;
    this.emitHUD();
  }

  private tryPayTransitFare(fare: number, serviceLabel: string): boolean {
    if (this.saveData.money < fare) {
      soundSystem.playRailwayBell();
      this.showNotification(`Uang tidak cukup untuk naik ${serviceLabel}! Butuh ${fare}$T (jual ikan di Toko Ikan dulu).`);
      return false;
    }
    this.saveData.money -= fare;
    this.hudState.money = this.saveData.money;
    const fareKind =
      fare === TRANSIT_FARES.park_ride
        ? 'park_ride'
        : fare === TRANSIT_FARES.train
          ? 'train'
          : fare === TRANSIT_FARES.cable_car
            ? 'cable_car'
            : 'bus';
    this.syncVaultInBackground({ action: 'pay_transit', fareKind });
    saveGameData(this.saveData);
    soundSystem.playCashRegister();
    return true;
  }

  private boardParkRide(
    rideType: 'ferris_wheel' | 'carousel' | 'swing' | 'pirate_ship',
    refX = this.playerPos.x,
    refZ = this.playerPos.z
  ) {
    if (!this.tryPayTransitFare(TRANSIT_FARES.park_ride, 'Wahana Permainan')) {
      return;
    }
    this.cancelFishing();
    if (this.sittingBench) {
      this.standUpFromBench();
    }
    if (this.activeVehicle) {
      this.exitVehicle();
    }
    const parks = this.world.getAllActiveAmusementParks();
    let bestPark: AmusementParkAnimRefs = this.world.amusementPark;
    let bestDist = Infinity;
    for (let i = 0; i < parks.length; i++) {
      const p = parks[i];
      const d = Math.hypot(p.worldOrigin.x - refX, p.worldOrigin.z - refZ);
      if (d < bestDist) {
        bestDist = d;
        bestPark = p;
      }
    }

    this.activeFerrisPark = bestPark;
    this.activeParkRide = rideType;
    this.inFerrisWheel = rideType === 'ferris_wheel';
    this.hudState.inFerrisWheel = true;
    this.hudState.activeParkRide = rideType;

    const rig = this.playerRig;
    if (rideType === 'ferris_wheel') {
      rig.root.visible = false;
      this.camYaw = 0;
      this.camPitch = 0.05;
      this.showNotification(
        `Naik Bianglala Raksasa (-${TRANSIT_FARES.park_ride}$T)! Geser layar / A-D untuk menengok kanan-kiri, E untuk turun.`
      );
    } else if (rideType === 'carousel') {
      const horse = bestPark.carouselHorses[0];
      if (horse) {
        rig.root.parent?.remove(rig.root);
        horse.group.add(rig.root);
        rig.root.visible = true;
        rig.contactShadow.visible = false;
        rig.root.scale.setScalar(1.36);
        rig.root.position.set(0, 0.30, -0.04);
        rig.root.rotation.set(0, 0, 0);
        rig.leftLegPivot.rotation.set(-1.12, 0, -0.22);
        rig.rightLegPivot.rotation.set(-1.12, 0, 0.22);
        rig.leftKneePivot.rotation.set(1.15, 0, 0);
        rig.rightKneePivot.rotation.set(1.15, 0, 0);
        rig.leftArmPivot.rotation.set(-0.68, 0, -0.14);
        rig.rightArmPivot.rotation.set(-0.68, 0, 0.14);
        rig.leftElbowPivot.rotation.set(-0.48, 0, 0);
        rig.rightElbowPivot.rotation.set(-0.48, 0, 0);
        this.alignRigSeatedBottomToLocalY(rig, 0.30, false);
      }
      this.showNotification(`Naik Komidi Putar (-${TRANSIT_FARES.park_ride}$T)! Tekan E untuk turun.`);
    } else if (rideType === 'swing') {
      const swing = bestPark.swingPivots[0];
      if (swing) {
        rig.root.parent?.remove(rig.root);
        swing.add(rig.root);
        rig.root.visible = true;
        rig.contactShadow.visible = false;
        rig.root.scale.setScalar(1.36);
        rig.root.position.set(0, -2.79, 0);
        rig.root.rotation.set(0, 0, 0);
        rig.leftLegPivot.rotation.set(-1.38, 0, -0.06);
        rig.rightLegPivot.rotation.set(-1.38, 0, 0.06);
        rig.leftKneePivot.rotation.set(1.18, 0, 0);
        rig.rightKneePivot.rotation.set(1.18, 0, 0);
        rig.leftArmPivot.rotation.set(-0.72, 0, -0.22);
        rig.rightArmPivot.rotation.set(-0.72, 0, 0.22);
        rig.leftElbowPivot.rotation.set(-0.55, 0, 0);
        rig.rightElbowPivot.rotation.set(-0.55, 0, 0);
        this.alignRigSeatedBottomToLocalY(rig, -2.79, true);
      }
      this.showNotification(`Naik Ayunan Taman (-${TRANSIT_FARES.park_ride}$T)! Tekan E untuk turun.`);
    } else {
      rig.root.parent?.remove(rig.root);
      bestPark.pirateShipPivot.add(rig.root);
      rig.root.visible = true;
      rig.contactShadow.visible = false;
      rig.root.scale.setScalar(1.36);
      rig.root.position.set(0, -3.94, 0);
      rig.root.rotation.set(0, Math.PI / 2, 0);
      rig.leftLegPivot.rotation.set(-1.46, 0, -0.08);
      rig.rightLegPivot.rotation.set(-1.46, 0, 0.08);
      rig.leftKneePivot.rotation.set(0.24, 0, 0);
      rig.rightKneePivot.rotation.set(0.24, 0, 0);
      rig.leftArmPivot.rotation.set(-0.62, 0, -0.14);
      rig.rightArmPivot.rotation.set(-0.62, 0, 0.14);
      rig.leftElbowPivot.rotation.set(-0.45, 0, 0);
      rig.rightElbowPivot.rotation.set(-0.45, 0, 0);
      this.alignRigSeatedBottomToLocalY(rig, -3.94, true);
      this.showNotification(`Naik Kapal Kora-Kora (-${TRANSIT_FARES.park_ride}$T)! Tekan E untuk turun.`);
    }

    soundSystem.playBikeBell();
    this.emitHUD();
  }

  private startGiantSlide(refX = this.playerPos.x, refZ = this.playerPos.z) {
    this.cancelFishing();
    if (this.sittingBench) {
      this.standUpFromBench();
    }
    if (this.activeVehicle) {
      this.exitVehicle();
    }
    const parks = this.world.getAllActiveAmusementParks();
    let bestPark: AmusementParkAnimRefs = this.world.amusementPark;
    let bestDist = Infinity;
    for (let i = 0; i < parks.length; i++) {
      const p = parks[i];
      const d = Math.hypot(p.slideTopWorld.x - refX, p.slideTopWorld.z - refZ);
      if (d < bestDist) {
        bestDist = d;
        bestPark = p;
      }
    }
    if (!bestPark.slideCurvePoints || bestPark.slideCurvePoints.length < 2) return;

    this.activeFerrisPark = bestPark;
    this.activeParkRide = 'giant_slide';
    this.inFerrisWheel = false;
    this.slideCurve = new THREE.CatmullRomCurve3(bestPark.slideCurvePoints);
    this.slideProgress = 0;
    this.slideSpeed = 0.095;
    this.hudState.inFerrisWheel = true;
    this.hudState.activeParkRide = 'giant_slide';

    const rig = this.playerRig;
    rig.root.parent?.remove(rig.root);
    this.scene.add(rig.root);
    rig.root.scale.setScalar((rig.root.userData.baseScale as number) || CHARACTER_WORLD_SCALE);
    rig.root.visible = !this.hideCharacter;
    rig.contactShadow.visible = false;
    rig.root.position.set(0, 0, 0);
    rig.root.rotation.order = 'YXZ';
    rig.root.rotation.set(0, 0, 0);
    // Seated sliding pose: thighs flat along slide trough, knees lightly bent, torso slightly reclined, arms raised in joy!
    rig.torso.rotation.set(-0.14, 0, 0);
    rig.leftLegPivot.rotation.set(-1.52, 0, -0.05);
    rig.rightLegPivot.rotation.set(-1.52, 0, 0.05);
    rig.leftKneePivot.rotation.set(0.22, 0, 0);
    rig.rightKneePivot.rotation.set(0.22, 0, 0);
    rig.leftArmPivot.rotation.set(-2.22, 0, -0.34);
    rig.rightArmPivot.rotation.set(-2.22, 0, 0.34);
    rig.leftElbowPivot.rotation.set(-0.25, 0, 0);
    rig.rightElbowPivot.rotation.set(-0.25, 0, 0);
    this.alignRigSeatedBottomToLocalY(rig, 0.025, true);
    this.slideSeatOffsetY = rig.root.position.y;

    soundSystem.playJump();
    this.showNotification('Meluncur di Perosotan Raksasa Berliku! Nikmati putarannya sampai bawah!');
    this.emitHUD();
  }

  private borrowFreeSkateboard(refX = this.playerPos.x, refZ = this.playerPos.z) {
    if (this.activeVehicle?.type === 'skateboard') {
      this.showNotification('Kamu sudah memakai Skateboard Gratis! Meluncur bebas di jalan raya atau Arena Half-Pipe.');
      return;
    }
    if (this.activeVehicle) {
      this.exitVehicle();
    }
    this.cancelFishing();
    if (this.sittingBench) {
      this.standUpFromBench();
    }

    // Reuse an existing unmounted skateboard nearby if available, else spawn a vibrant new free board
    let board: VehicleInstance | null = null;
    let bestDist = 14;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.type !== 'skateboard' || v === this.halfPipeBoard) continue;
      const d = Math.hypot(v.group.position.x - refX, v.group.position.z - refZ);
      if (d < bestDist) {
        bestDist = d;
        board = v;
      }
    }

    if (!board) {
      const palette = [0xf97316, 0x06b6d4, 0xec4899, 0x84cc16, 0xa855f7, 0xfacc15];
      const color = palette[Math.floor(Math.random() * palette.length)];
      const existingBoards = this.vehicles.filter((v) => v.type === 'skateboard');
      if (existingBoards.length >= 6) {
        board = existingBoards[0];
      } else {
        board = createVehicleMesh('skateboard', color, `free_skate_${Date.now()}`, { hasNpcRider: false });
        this.adventureRoot.add(board.group);
        this.vehicles.push(board);
        this.parkedAmbientMeta.set(board, { popRank: 0, isOuter: false });
      }
      const spawnX = refX - 1.35;
      const spawnZ = refZ;
      const spawnY = this.world.getGroundHeight(spawnX, spawnZ);
      board.group.position.set(spawnX, spawnY, spawnZ);
      board.group.rotation.set(0, -Math.PI * 0.5, 0);
      board.bodyGroup.rotation.set(0, 0, 0);
    }

    this.enterVehicle(board);
  }

  private startHalfPipeRide() {
    this.cancelFishing();
    if (this.sittingBench) {
      this.standUpFromBench();
    }

    let board: VehicleInstance | null = null;
    if (this.activeVehicle?.type === 'skateboard') {
      board = this.activeVehicle;
      this.exitVehicle();
    } else if (this.activeVehicle) {
      this.exitVehicle();
    }

    if (!board) {
      // Find a nearby skateboard or spawn a fresh free board for the Half-Pipe
      const hp = this.world.halfPipeDef;
      let bestDist = 24;
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (v.type !== 'skateboard') continue;
        const d = Math.hypot(v.group.position.x - hp.centerX, v.group.position.z - hp.centerZ);
        if (d < bestDist) {
          bestDist = d;
          board = v;
        }
      }
      if (!board) {
        board = createVehicleMesh('skateboard', 0xf97316, `hp_skate_${Date.now()}`, { hasNpcRider: false });
        this.adventureRoot.add(board.group);
        this.vehicles.push(board);
        this.parkedAmbientMeta.set(board, { popRank: 0, isOuter: false });
      }
    }

    const hp = this.world.halfPipeDef;
    const maxS = hp.flatHalfLen + hp.curveRadius;
    this.halfPipeBoard = board;
    this.halfPipeS = -maxS + 0.14;
    this.halfPipeVel = 8.4;
    this.halfPipeAirY = 0;
    this.halfPipeAirVel = 0;
    this.halfPipeSpin = 0;
    this.halfPipeZOffset = 0;

    if (board.group.parent !== this.scene) {
      this.scene.add(board.group);
    }
    board.group.visible = true;
    board.bodyGroup.rotation.set(0, 0, 0);

    // Mount player rig onto skateboard deck in athletic sideways skater stance
    const rig = this.playerRig;
    rig.root.parent?.remove(rig.root);
    board.bodyGroup.add(rig.root);
    const seatCfg = VEHICLE_SEAT_CONFIG.skateboard?.driver ?? {
      x: 0,
      y: 0.155,
      z: 0,
      yaw: Math.PI * 0.36,
      pose: 'skateboarder' as const,
    };
    rig.root.scale.setScalar((rig.root.userData.baseScale as number) || CHARACTER_WORLD_SCALE);
    rig.root.position.set(seatCfg.x, seatCfg.y, seatCfg.z);
    rig.root.rotation.set(0, seatCfg.yaw ?? Math.PI * 0.36, 0);
    rig.root.visible = !this.hideCharacter;
    rig.contactShadow.visible = false;
    poseVehicleCharacterRig(rig, seatCfg.pose);

    this.activeParkRide = 'halfpipe';
    this.inFerrisWheel = false;
    this.hudState.inFerrisWheel = true;
    this.hudState.activeParkRide = 'halfpipe';
    // Side-on spectator camera angle looking across the Letter-U Half-Pipe
    this.camYaw = 0;
    this.camPitch = 0.24;

    soundSystem.playJump();
    this.showNotification(
      'Lintasan Half-Pipe Leter U! Tahan (W) pompa kecepatan · (A/D) geser sisi · (Space) trik putar 360° di udara · (E) turun.'
    );
    this.emitHUD();
  }

  private exitParkRide(slideFinished = false) {
    if (!this.inFerrisWheel && !this.activeParkRide) return;
    const ridePark = this.activeFerrisPark ?? this.world.amusementPark;
    const rideType = this.activeParkRide ?? 'ferris_wheel';
    this.inFerrisWheel = false;
    this.activeParkRide = null;
    this.activeFerrisPark = null;
    this.slideCurve = null;

    // Detach player back to main scene & reset limb poses
    const rig = this.playerRig;
    rig.root.parent?.remove(rig.root);
    this.scene.add(rig.root);
    rig.root.scale.setScalar((rig.root.userData.baseScale as number) || CHARACTER_WORLD_SCALE);
    rig.root.visible = !this.hideCharacter;
    rig.contactShadow.visible = true;
    rig.root.rotation.order = 'XYZ';
    rig.root.rotation.set(0, this.playerYaw, 0);
    rig.torso.rotation.set(0, 0, 0);
    rig.leftArmPivot.rotation.set(0, 0, 0);
    rig.rightArmPivot.rotation.set(0, 0, 0);
    rig.leftElbowPivot.rotation.set(0, 0, 0);
    rig.rightElbowPivot.rotation.set(0, 0, 0);
    rig.leftLegPivot.rotation.set(0, 0, 0);
    rig.rightLegPivot.rotation.set(0, 0, 0);
    rig.leftKneePivot.rotation.set(0, 0, 0);
    rig.rightKneePivot.rotation.set(0, 0, 0);

    let landX = ridePark.worldOrigin.x - 16;
    let landZ = ridePark.worldOrigin.z + 12;
    let landRefY = ridePark.worldOrigin.y + 0.25;
    if (rideType === 'ferris_wheel') {
      landX = ridePark.ferrisCenterWorld.x;
      landZ = ridePark.ferrisCenterWorld.z + 7.5;
    } else if (rideType === 'carousel') {
      landX = ridePark.worldOrigin.x - 11;
      landZ = ridePark.worldOrigin.z + 2.4;
    } else if (rideType === 'swing') {
      landX = ridePark.worldOrigin.x - 11;
      landZ = ridePark.worldOrigin.z + 12.6;
    } else if (rideType === 'pirate_ship') {
      landX = ridePark.worldOrigin.x + 1;
      landZ = ridePark.worldOrigin.z + 13.6;
    } else if (rideType === 'giant_slide') {
      landX = ridePark.slideExitWorld.x;
      landZ = ridePark.slideExitWorld.z;
      landRefY = ridePark.slideExitWorld.y;
      this.slideCooldown = 3.0;
    } else if (rideType === 'halfpipe') {
      const hp = this.world.halfPipeDef;
      landX = hp.centerX + hp.flatHalfLen + hp.curveRadius + 2.6;
      landZ = hp.centerZ + hp.halfWidthZ + 2.1;
      landRefY = hp.baseY;
      if (this.halfPipeBoard) {
        const b = this.halfPipeBoard;
        const bx = landX - 1.3;
        const bz = landZ + 0.4;
        const by = this.world.getGroundHeight(bx, bz, hp.baseY);
        b.group.position.set(bx, by, bz);
        b.group.rotation.set(0, Math.PI * 0.5, 0);
        b.bodyGroup.rotation.set(0, 0, 0);
        this.adventureRoot.add(b.group);
        this.halfPipeBoard = null;
      }
    }

    const landY = this.world.getGroundHeight(landX, landZ, landRefY);
    this.playerPos.set(landX, landY, landZ);
    rig.root.position.copy(this.playerPos);
    this.restoreHiddenCockpitTargets();
    this.cockpitSystem?.hide();
    rig.root.visible = !this.hideCharacter;

    this.hudState.inFerrisWheel = false;
    this.hudState.activeParkRide = null;
    if (rideType === 'giant_slide' && slideFinished) {
      soundSystem.playMissionComplete();
      this.showNotification('Wuuush! Berhasil meluncur dari Perosotan Raksasa Berliku!');
    } else if (rideType === 'halfpipe') {
      this.showNotification(
        'Keluar dari Half-Pipe! Skateboard gratis terparkir di sebelahmu — tekan (E) untuk mengendarainya di jalan raya!'
      );
    } else {
      const labelMap: Record<string, string> = {
        ferris_wheel: 'Bianglala Raksasa',
        carousel: 'Komidi Putar',
        swing: 'Ayunan Taman',
        pirate_ship: 'Kapal Kora-Kora',
        giant_slide: 'Perosotan Raksasa Berliku',
        halfpipe: 'Lintasan Half-Pipe Leter U',
      };
      this.showNotification(`Turun dari ${labelMap[rideType] || 'Wahana Bermain'}.`);
    }
    this.emitHUD();
  }

  public openBusTransportModal() {
    if (!this.hudState.started || this.hudState.paused) return;
    if (!this.isAuthenticated && this.authStateResolved) {
      this.hudState.loginPromptOpen = true;
      this.showNotification('Login dengan Google untuk memakai Bus Kota keluar area awal!');
      this.emitHUD();
      return;
    }
    this.cancelFishing();
    this.hudState.busDestinations = this.world.getAllActiveBusStops();
    this.hudState.activeModal = 'bus_transport';
    this.emitHUD();
  }

  public teleportBusToDestination(destOrId: string | BusStopDestination) {
    let dest: BusStopDestination | undefined;
    if (typeof destOrId === 'string') {
      const allStops = this.world.getAllActiveBusStops();
      dest =
        allStops.find((d) => d.id === destOrId) ||
        CORE_BUS_DESTINATIONS.find((d) => d.id === destOrId);
      if (!dest) {
        const dynMatch = /^bus_(?:dyn|world)_(-?\d+)_(-?\d+)$/.exec(destOrId);
        if (dynMatch) {
          dest = resolveBusDestinationForCell(Number(dynMatch[1]), Number(dynMatch[2]));
        } else {
          dest = CORE_BUS_DESTINATIONS[0];
        }
      }
    } else {
      dest = destOrId;
    }
    if (!dest) return;

    if (!this.tryPayTransitFare(TRANSIT_FARES.bus, 'Bus Transport')) {
      return;
    }

    this.cancelFishing();
    if (this.sittingBench) this.standUpFromBench();
    if (this.inTrain) this.exitTrain();
    if (this.inExpressTrain) this.exitExpressTrain();
    if (this.inCableCar) this.exitCableCar();
    if (this.inFerrisWheel || this.activeParkRide) this.exitParkRide();

    if (!this.saveData.ownedVehicles.includes('bus')) {
      this.saveData = unlockVehicleInSave(this.saveData, 'bus');
      this.hudState.ownedVehicles = [...this.saveData.ownedVehicles];
    }

    const nearDestBus = this.vehicles.find(
      (veh) =>
        veh.type === 'bus' &&
        !veh.isNpcTraffic &&
        Math.hypot(veh.group.position.x - dest.busX, veh.group.position.z - dest.busZ) < 10
    );
    let bus =
      nearDestBus ||
      (this.activeVehicle?.type === 'bus'
        ? this.activeVehicle
        : this.vehicles.find((veh) => veh.type === 'bus' && !veh.isNpcTraffic));

    if (this.activeVehicle && this.activeVehicle !== bus) {
      this.exitVehicle();
    }

    if (!bus) {
      bus = createVehicleMesh('bus', VEHICLE_SPECS.bus.color, 'transit', { hasNpcRider: false });
      this.scene.add(bus.group);
      this.vehicles.push(bus);
    }

    // Synchronously stream & build chunks at destination first so road/bridge elevation is exact!
    this.world.chunkManager.update(dest.busX, dest.busZ, true);
    this.syncChunkParkedVehicles(true);
    const groundY = this.world.getGroundHeight(dest.busX, dest.busZ, 0.5);

    bus.speed = 0;
    bus.steering = 0;
    bus.fuel = Math.max(bus.fuel, 85);
    bus.health = 100;
    bus.group.position.set(dest.busX, groundY, dest.busZ);
    bus.group.rotation.y = dest.busYaw;
    bus.bodyGroup.rotation.set(0, 0, 0);
    bus.group.visible = true;

    if (this.activeVehicle !== bus) {
      this.enterVehicle(bus, { skipFare: true });
    }
    this.playerPos.copy(bus.group.position);
    this.playerYaw = dest.busYaw;
    this.camYaw = dest.busYaw;
    this.playerBlockedTimer = 0;
    this.vehicleBlockedTimer = 0;

    const cityInfo = getCityInfoAt(dest.busX, dest.busZ);
    this.hudState.currentCityCode = cityInfo.code;
    this.hudState.currentCityName = cityInfo.name;
    this.hudState.inBus = true;
    this.hudState.busDestinations = this.world.getAllActiveBusStops();
    this.hudState.activeModal = 'none';
    soundSystem.playTrainHorn();
    this.showNotification(`Bus tiba di [${dest.cityCode}] ${dest.name} (-${TRANSIT_FARES.bus}$T)!`);
    this.emitHUD();
  }

  private boardTrain(stationLoopDist?: number, stationName?: string) {
    if (!this.isAuthenticated && this.authStateResolved) {
      this.hudState.loginPromptOpen = true;
      this.showNotification('Login dengan Google untuk naik Kereta Wisata!');
      this.emitHUD();
      return;
    }
    if (!this.tryPayTransitFare(TRANSIT_FARES.train, 'Kereta Wisata')) {
      return;
    }
    this.cancelFishing();
    if (this.sittingBench) {
      this.standUpFromBench();
    }
    if (this.ridingDriverUid) {
      this.exitPassengerRide();
    }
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
    this.syncActiveTransitPlayerRig();
    this.hudState.inTrain = true;
    this.hudState.trainSpeedBoost = false;
    this.hudState.trainStationName = stationName || 'Kereta Wisata Kota';
    soundSystem.playTrainHorn();
    this.showNotification(`Naik Kereta Wisata (-${TRANSIT_FARES.train}$T)! Tekan E untuk turun atau W untuk percepat.`);
    this.emitHUD();
  }

  private exitTrain() {
    if (!this.inTrain) return;
    const rw = this.world.railway;
    this.inTrain = false;
    this.trainSpeedBoost = false;
    rw.train.passengerDummy.visible = false;
    this.detachPlayerRigFromVehicle();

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
    this.playerRig.root.visible = !this.hideCharacter;
    this.hudState.inTrain = false;
    this.hudState.trainSpeedBoost = false;
    this.showNotification(nearStation ? `Turun di ${nearStation.name}` : 'Turun dari Kereta Wisata.');
    this.emitHUD();
  }

  private boardExpressTrain(stationLoopDist?: number, stationName?: string) {
    if (!this.isAuthenticated && this.authStateResolved) {
      this.hudState.loginPromptOpen = true;
      this.showNotification('Login dengan Google untuk naik Kereta Cepat Metropolitan!');
      this.emitHUD();
      return;
    }
    if (!this.tryPayTransitFare(TRANSIT_FARES.train, 'Kereta Cepat Metropolitan')) {
      return;
    }
    this.cancelFishing();
    if (this.sittingBench) {
      this.standUpFromBench();
    }
    if (this.ridingDriverUid) {
      this.exitPassengerRide();
    }
    if (this.activeVehicle) {
      this.exitVehicle();
    }
    const exRw = this.world.expressRailway;
    if (stationLoopDist !== undefined) {
      const distOnLoop = Math.min(
        Math.abs(exRw.trainDist - stationLoopDist),
        EXPRESS_RAIL_LOOP_LENGTH - Math.abs(exRw.trainDist - stationLoopDist)
      );
      if (distOnLoop > 40) {
        exRw.trainDist = stationLoopDist;
        exRw.dwellTimer = 1.4;
        exRw.stoppedAtStationId = null;
      }
    }
    this.inExpressTrain = true;
    this.expressTrainSpeedBoost = false;
    this.syncActiveTransitPlayerRig();
    this.hudState.inExpressTrain = true;
    this.hudState.expressTrainSpeedBoost = false;
    this.hudState.expressTrainStationName = stationName || 'Kereta Cepat Metropolitan';
    soundSystem.playTrainHorn();
    this.showNotification(
      `Naik Kereta Cepat Metropolitan (-${TRANSIT_FARES.train}$T)! Tekan E untuk turun atau W untuk percepat.`
    );
    this.emitHUD();
  }

  private exitExpressTrain() {
    if (!this.inExpressTrain) return;
    const exRw = this.world.expressRailway;
    this.inExpressTrain = false;
    this.expressTrainSpeedBoost = false;
    exRw.train.passengerDummy.visible = false;
    this.detachPlayerRigFromVehicle();

    const nearStation = EXPRESS_RAIL_STATIONS.find(
      (st) => Math.hypot(exRw.trainX - st.x, exRw.trainZ - st.z) < 42
    );

    if (nearStation) {
      const platX = nearStation.x + 5.1 * Math.sin(nearStation.rotY);
      const platZ = nearStation.z + 5.1 * Math.cos(nearStation.rotY);
      this.world.chunkManager.update(platX, platZ, true);
      this.playerPos.set(platX, nearStation.platformY + 0.08, platZ);
    } else {
      const sample = sampleExpressRailAtDist(exRw.trainDist - 12.2);
      const sideX = sample.x + Math.sin(sample.yaw) * 4.5;
      const sideZ = sample.z + Math.cos(sample.yaw) * 4.5;
      this.world.chunkManager.update(sideX, sideZ, true);
      const safeY = sample.y < -1.0 ? sample.y + 0.45 : this.world.getGroundHeight(sideX, sideZ);
      this.playerPos.set(sideX, safeY, sideZ);
    }

    this.playerVelY = 0;
    this.isGrounded = true;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.visible = !this.hideCharacter;
    this.hudState.inExpressTrain = false;
    this.hudState.expressTrainSpeedBoost = false;
    this.hudState.speedKmh = 0;
    this.showNotification(
      nearStation
        ? `Turun di ${nearStation.name}`
        : 'Turun dari Kereta Cepat Metropolitan.'
    );
    this.emitHUD();
  }

  private boardCableCar(stationLoopDist?: number, stationName?: string) {
    if (!this.isAuthenticated && this.authStateResolved) {
      this.hudState.loginPromptOpen = true;
      this.showNotification('Login dengan Google untuk naik KRL Gantung / Monorel!');
      this.emitHUD();
      return;
    }
    if (!this.tryPayTransitFare(TRANSIT_FARES.cable_car, 'KRL Gantung / Monorel')) {
      return;
    }
    this.cancelFishing();
    if (this.sittingBench) {
      this.standUpFromBench();
    }
    if (this.ridingDriverUid) {
      this.exitPassengerRide();
    }
    if (this.activeVehicle) {
      this.exitVehicle();
    }
    const cc = this.world.cableCar;
    const loopLen = getMonorailLoopLength();
    let bestIdx = 0;
    let bestDelta = Infinity;
    if (stationLoopDist !== undefined) {
      cc.trainDists.forEach((d, i) => {
        const diff = Math.abs(d - stationLoopDist);
        const wrapDiff = Math.min(diff, loopLen - diff);
        if (wrapDiff < bestDelta) {
          bestDelta = wrapDiff;
          bestIdx = i;
        }
      });
      // Bring nearest suspended KRL train smoothly to the station platform for instant boarding
      if (bestDelta > 22) {
        const shift = stationLoopDist - cc.trainDists[bestIdx];
        for (let i = 0; i < cc.trainDists.length; i++) {
          cc.trainDists[i] = ((cc.trainDists[i] + shift) % loopLen + loopLen) % loopLen;
        }
        cc.dwellTimer = 1.2;
      }
    }
    cc.activeTrainIdx = bestIdx;
    this.inCableCar = true;
    this.cableCarSpeedBoost = false;
    this.syncActiveTransitPlayerRig();
    this.hudState.inCableCar = true;
    this.hudState.cableCarSpeedBoost = false;
    this.hudState.cableCarStationName = stationName || 'Monorel / KRL Gantung Antar-Kota';
    soundSystem.playBikeBell();
    this.showNotification(`Naik Monorel / KRL Gantung (-${TRANSIT_FARES.cable_car}$T)! Tekan C kamera, W percepat, E turun.`);
    this.emitHUD();
  }

  private exitCableCar() {
    if (!this.inCableCar) return;
    const cc = this.world.cableCar;
    this.inCableCar = false;
    this.cableCarSpeedBoost = false;
    cc.trains.forEach((tr) => {
      tr.passengerDummy.visible = false;
    });
    this.detachPlayerRigFromVehicle();

    const nearStation = CABLE_CAR_STATIONS.find(
      (st) => Math.hypot(cc.leadX - st.x, cc.leadZ - st.z) < 48
    );

    if (nearStation) {
      const sp = sampleCableCarAtDist(nearStation.loopDist);
      const rightX = Math.cos(sp.yaw);
      const rightZ = -Math.sin(sp.yaw);
      const landX = nearStation.x + rightX * 5.2;
      const landZ = nearStation.z + rightZ * 5.2;
      this.playerPos.set(landX, this.world.getGroundHeight(landX, landZ), landZ);
    } else {
      let landX = cc.leadX;
      let landZ = cc.leadZ;
      if (getWaterSurfaceAndDepth(landX, landZ).inWater || this.checkCollision(landX, landZ, 0.8)) {
        for (const r of [5, 10, 16, 24]) {
          let found = false;
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2;
            const tx = cc.leadX + Math.cos(ang) * r;
            const tz = cc.leadZ + Math.sin(ang) * r;
            if (!getWaterSurfaceAndDepth(tx, tz).inWater && !this.checkCollision(tx, tz, 0.8)) {
              landX = tx;
              landZ = tz;
              found = true;
              break;
            }
          }
          if (found) break;
        }
      }
      this.playerPos.set(landX, this.world.getGroundHeight(landX, landZ), landZ);
    }

    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.visible = !this.hideCharacter;
    this.hudState.inCableCar = false;
    this.hudState.cableCarSpeedBoost = false;
    this.hudState.speedKmh = 0;
    this.showNotification(
      nearStation ? `Turun di ${nearStation.name}` : 'Turun dari Monorel / KRL Gantung.'
    );
    this.emitHUD();
  }

  private handleZoneInteraction(zone: InteractZone) {
    if (zone.type === 'train_station') {
      const st = TRAIN_STATIONS.find((s) => `zone_${s.id}` === zone.id);
      this.boardTrain(st?.loopDist, st?.name);
      return;
    }

    if (zone.type === 'express_train_station') {
      const st = EXPRESS_RAIL_STATIONS.find((s) => `zone_${s.id}` === zone.id);
      this.boardExpressTrain(st?.loopDist, st?.name);
      return;
    }

    if (zone.type === 'cable_car_station') {
      const st = CABLE_CAR_STATIONS.find((s) => `zone_${s.id}` === zone.id);
      this.boardCableCar(st?.loopDist, st?.name);
      return;
    }

    if (zone.type === 'fish_market') {
      this.cancelFishing();
      if (this.sittingBench) this.standUpFromBench();
      this.hudState.activeModal = 'fish_market';
      this.emitHUD();
      return;
    } else if (zone.type === 'gas_station') {
      const targetCar = this.activeVehicle || this.findNearestVehicle(zone.x, zone.z, 12);
      if (!targetCar) {
        this.showNotification('Bawa mobilmu ke Pom Bensin untuk mengisi bahan bakar!');
        return;
      }
      const cost = 25;
      if (this.saveData.money < cost) {
        this.showNotification('Uang tidak cukup untuk isi bensin (25$T)!');
        return;
      }
      this.saveData.money -= cost;
      targetCar.fuel = 100;
      this.hudState.money = this.saveData.money;
      this.hudState.fuel = 100;
      this.syncVaultInBackground({ action: 'pay_transit', fareKind: 'gas_refill' });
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
        this.syncVaultInBackground({ action: 'claim_delivery_reward' });
        soundSystem.playCashRegister();
        this.showNotification('Paket suku cadang diterima Bengkel! Bonus +120$T');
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
    } else if (zone.type === 'retail_shop' && zone.shopId) {
      this.hudState.activeRetailShopId = zone.shopId;
      this.hudState.activeModal = 'retail_shop';
      this.emitHUD();
    } else if (zone.type === 'bed') {
      this.trySleepInBed();
    } else if (zone.type === 'elevator' && zone.elevatorId) {
      const elev = this.getActiveElevators().find((e) => e.id === zone.elevatorId);
      if (elev) {
        let bestIdx = 0;
        let bestDiff = Infinity;
        elev.floors.forEach((f, idx) => {
          const diff = Math.abs(f.y - this.playerPos.y);
          if (diff < bestDiff) {
            bestDiff = diff;
            bestIdx = idx;
          }
        });
        this.hudState.activeElevator = elev;
        this.hudState.activeElevatorFloorIdx = bestIdx;
        this.hudState.activeModal = 'elevator';
        this.emitHUD();
      }
    } else if (
      zone.type === 'ferris_wheel' ||
      zone.type === 'carousel' ||
      zone.type === 'swing' ||
      zone.type === 'pirate_ship'
    ) {
      this.boardParkRide(zone.type, zone.x, zone.z);
    } else if (zone.type === 'giant_slide') {
      this.startGiantSlide(zone.x, zone.z);
    } else if (zone.type === 'skateboard_rack') {
      this.borrowFreeSkateboard(zone.x, zone.z);
    } else if (zone.type === 'halfpipe_ramp') {
      this.startHalfPipeRide();
    } else if (zone.type === 'bus_stop' || zone.type === 'bus_terminal') {
      this.openBusTransportModal();
    } else if (zone.type === 'park_bench') {
      this.sitOnParkBench(zone);
    } else if (zone.type === 'warehouse') {
      if (this.activeCourierJob?.jobKind === 'farm_harvest' && this.activeCourierJob.pickedUp) {
        this.showNotification(
          `Kamu membawa muatan panen untuk ${this.activeCourierJob.dropoffLabel}. Dekati titik bongkar tujuan lalu tekan (E)!`
        );
      } else if (!this.activeCourierJob) {
        this.requestJobOffer('farm_harvest');
      } else {
        this.showNotification(`${zone.label}: Gudang penerima hasil panen perkebunan.`);
      }
    } else if (zone.type === 'farm_plantation') {
      if (!this.activeCourierJob) {
        this.requestJobOffer('farm_harvest');
      } else if (this.activeCourierJob.jobKind === 'farm_supply' && !this.activeCourierJob.pickedUp) {
        this.showNotification(
          `Perkebunan membutuhkan ${this.activeCourierJob.requiredItemName}! Beli dulu di Toko Pupuk & Bibit Tani.`
        );
      } else {
        this.showNotification(`${zone.label}: Perkebunan aktif memasok hasil panen dan menerima pupuk & bibit.`);
      }
    } else if (zone.type === 'valley_tunnel') {
      this.openTunnelPortalModal();
    } else if (zone.type === 'secret_spot') {
      this.advanceMission('m_secret', 1);
      this.showNotification('Selamat! Kamu menemukan Monumen Emas Rahasia!');
    }
  }

  private alignRigSeatedBottomToLocalY(
    rig: WorldPlayerRig,
    targetSeatY: number,
    includeThighs = true
  ) {
    const parent = rig.root.parent || this.scene;
    parent.updateMatrixWorld(true);
    _invParentMat.copy(parent.matrixWorld).invert();
    _sitBox.makeEmpty();
    const visit = (obj: THREE.Object3D) => {
      if (obj.name === 'KneeLeftPivot' || obj.name === 'KneeRightPivot' || obj.name === 'TorsoPivot') {
        return;
      }
      if (
        (obj as THREE.Mesh).isMesh &&
        (obj.name === 'WaistBand' || (includeThighs && obj.name === 'Thigh'))
      ) {
        const m = obj as THREE.Mesh;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        if (m.geometry.boundingBox) {
          _partBox.copy(m.geometry.boundingBox);
          _partMat.multiplyMatrices(_invParentMat, m.matrixWorld);
          _partBox.applyMatrix4(_partMat);
          _sitBox.union(_partBox);
        }
      }
      for (let i = 0; i < obj.children.length; i++) {
        visit(obj.children[i]);
      }
    };
    visit(rig.baseRig.pelvis);
    if (!_sitBox.isEmpty() && Number.isFinite(_sitBox.min.y)) {
      rig.root.position.y += targetSeatY - _sitBox.min.y;
    }
  }

  private sitOnParkBench(zone: InteractZone) {
    this.cancelFishing();
    if (this.ridingDriverUid) {
      this.exitPassengerRide();
    }
    if (this.activeVehicle) {
      this.exitVehicle();
    }
    const preSitX = this.playerPos.x;
    const preSitY = this.playerPos.y;
    const preSitZ = this.playerPos.z;
    const yaw = zone.seatYaw ?? 0;
    const seatTopY = zone.y ?? 0.70;
    const sx = zone.x + Math.sin(yaw) * 0.05;
    const sz = zone.z + Math.cos(yaw) * 0.05;

    const rig = this.playerRig;
    rig.root.position.set(sx, seatTopY, sz);
    rig.root.rotation.set(0, yaw, 0);
    rig.root.visible = true;
    rig.leftLegPivot.rotation.set(-1.46, 0, -0.05);
    rig.rightLegPivot.rotation.set(-1.46, 0, 0.05);
    rig.leftKneePivot.rotation.set(1.42, 0, 0);
    rig.rightKneePivot.rotation.set(1.42, 0, 0);
    rig.leftArmPivot.rotation.set(-0.24, 0, -0.15);
    rig.rightArmPivot.rotation.set(-0.24, 0, 0.15);
    rig.leftElbowPivot.rotation.set(-0.52, 0, 0);
    rig.rightElbowPivot.rotation.set(-0.52, 0, 0);
    this.alignRigSeatedBottomToLocalY(rig, seatTopY, true);

    this.sittingBench = {
      x: zone.x,
      y: seatTopY,
      z: zone.z,
      yaw,
      preSitX,
      preSitY,
      preSitZ,
    };
    this.playerPos.copy(rig.root.position);
    this.playerYaw = yaw;
    this.playerVelY = 0;
    this.isGrounded = true;
    this.playerBlockedTimer = 0;
    const isEn = (this.saveData.settings.language ?? 'id') === 'en';
    let sitMsg = isEn
      ? 'Relaxing on the park bench. Press E or move to stand up.'
      : 'Duduk santai menikmati Taman Bunga Sakura. Tekan E atau bergerak untuk berdiri.';
    if (/batang kayu|api unggun/i.test(zone.label)) {
      sitMsg = isEn
        ? 'Warming up on the campfire log. Press E or move to stand up.'
        : 'Duduk santai di batang pohon dekat api unggun. Tekan E atau bergerak untuk berdiri.';
    } else if (/halte|terminal|bus/i.test(zone.label)) {
      sitMsg = isEn
        ? 'Waiting on the bus stop bench. Press E or move to stand up.'
        : 'Duduk menunggu di bangku halte bus. Tekan E atau bergerak untuk berdiri.';
    } else if (/stasiun|krl|monorel/i.test(zone.label)) {
      sitMsg = isEn
        ? 'Waiting on the station bench. Press E or move to stand up.'
        : 'Duduk menunggu di bangku stasiun. Tekan E atau bergerak untuk berdiri.';
    } else if (/dermaga/i.test(zone.label)) {
      sitMsg = isEn
        ? 'Relaxing on the pier bench. Press E or move to stand up.'
        : 'Duduk santai di bangku dermaga. Tekan E atau bergerak untuk berdiri.';
    }
    this.showNotification(sitMsg);
    this.emitHUD();
  }

  private standUpFromBench() {
    if (!this.sittingBench) return;
    const b = this.sittingBench;
    this.sittingBench = null;

    // Pick the first collision-free & dry exit spot so the player never gets trapped in bench/campfire colliders!
    const candidates: { x: number; z: number }[] = [
      { x: b.x + Math.sin(b.yaw) * 1.55, z: b.z + Math.cos(b.yaw) * 1.55 },
      { x: b.x + Math.sin(b.yaw) * 1.95, z: b.z + Math.cos(b.yaw) * 1.95 },
      { x: b.preSitX, z: b.preSitZ },
    ];
    for (const r of [1.75, 2.3]) {
      for (let i = 0; i < 12; i++) {
        const a = b.yaw + (i * Math.PI * 2) / 12;
        candidates.push({ x: b.x + Math.sin(a) * r, z: b.z + Math.cos(a) * r });
      }
    }

    let exitX = b.preSitX;
    let exitZ = b.preSitZ;
    let exitY = this.world.getGroundHeight(exitX, exitZ, Math.max(b.preSitY, b.y) + 0.5);
    for (const c of candidates) {
      const gy = this.world.getGroundHeight(c.x, c.z, Math.max(b.preSitY, b.y) + 0.5);
      const water = getWaterSurfaceAndDepth(c.x, c.z);
      if (!water.inWater && !this.checkCollision(c.x, c.z, 0.58, undefined, gy)) {
        exitX = c.x;
        exitZ = c.z;
        exitY = gy;
        break;
      }
    }

    this.playerPos.set(exitX, exitY, exitZ);
    this.playerYaw = b.yaw;
    this.playerVelY = 0;
    this.isGrounded = true;
    this.playerBlockedTimer = 0;

    const rig = this.playerRig;
    rig.root.position.copy(this.playerPos);
    rig.root.rotation.set(0, b.yaw, 0);
    rig.leftLegPivot.rotation.set(0, 0, 0);
    rig.rightLegPivot.rotation.set(0, 0, 0);
    rig.leftKneePivot.rotation.set(0, 0, 0);
    rig.rightKneePivot.rotation.set(0, 0, 0);
    rig.leftArmPivot.rotation.set(0, 0, 0);
    rig.rightArmPivot.rotation.set(0, 0, 0);
    rig.leftElbowPivot.rotation.set(0, 0, 0);
    rig.rightElbowPivot.rotation.set(0, 0, 0);
    this.emitHUD();
  }

  private getStaminaSpeedMultiplier(isVehicle: boolean): number {
    const turboMult = this.turboBoostTimer > 0 ? (isVehicle ? 1.25 : 1.45) : 1.0;
    const primaMult = this.stamina >= 80 ? (isVehicle ? 1.08 : 1.12) : 1.0;
    if (this.stamina >= 35) return primaMult * turboMult;
    const t = THREE.MathUtils.clamp(this.stamina / 35, 0, 1);
    const lowMult = isVehicle ? THREE.MathUtils.lerp(0.74, 1.0, t) : THREE.MathUtils.lerp(0.68, 1.0, t);
    return lowMult * turboMult;
  }

  private consumeStaminaHours(deltaHours: number) {
    if (deltaHours <= 0) return;
    // 1 full meal (100% stamina) lasts 5 full in-game days = 120 in-game hours; Shield slows drain by 75%
    const shieldFactor = this.staminaShieldTimer > 0 ? 0.25 : 1.0;
    this.stamina = Math.max(0, this.stamina - (deltaHours / 120) * 100 * shieldFactor);
    if (Math.abs(this.stamina - this.lastSavedStamina) >= 2 || (this.stamina === 0 && this.lastSavedStamina > 0)) {
      this.saveData.stamina = Math.round(this.stamina);
      this.lastSavedStamina = this.stamina;
      saveGameData(this.saveData);
    }
    if (this.stamina < 25 && !this.lowStaminaWarned) {
      this.lowStaminaWarned = true;
      const isEn = (this.saveData.settings.language ?? 'id') === 'en';
      this.showNotification(
        isEn
          ? 'Stamina is running low! Eat a food pack or buy food at any shop.'
          : 'Stamina mulai habis! Gunakan Paket Makan / Klaim Bonus Stamina / beli makanan di kedai.'
      );
    }
  }

  private isOpenPassengerRideVehicle(type: VehicleType): boolean {
    return (
      type === 'motorbike' ||
      type === 'cub' ||
      type === 'street_naked' ||
      type === 'motorsport' ||
      type === 'scooter' ||
      type === 'bicycle' ||
      type === 'motor_roda3' ||
      type === 'colt_pickup' ||
      type === 'jeep_open' ||
      type === 'sedan_cabrio'
    );
  }

  private attachPlayerRigToTransitSeat(
    parent: THREE.Object3D,
    x: number,
    seatTopY: number,
    z: number,
    yaw: number,
    visible: boolean
  ) {
    const rig = this.playerRig;
    rig.root.parent?.remove(rig.root);
    parent.add(rig.root);
    rig.contactShadow.visible = false;
    rig.root.scale.setScalar(1.48);
    rig.root.position.set(x, seatTopY, z);
    rig.root.rotation.set(0, yaw, 0);
    poseVehicleCharacterRig(rig, 'car_seat');
    this.alignRigSeatedBottomToLocalY(rig, seatTopY, true);
    rig.root.visible = visible;
  }

  private syncActiveTransitPlayerRig(): boolean {
    const insideTransit = this.hideCharacter || this.cameraMode === 'hood';
    if (this.inTrain) {
      const rw = this.world.railway;
      rw.train.passengerDummy.visible = false;
      this.attachPlayerRigToTransitSeat(
        rw.train.wagons[0],
        0.05,
        1.51,
        0.88,
        Math.PI / 2,
        !insideTransit
      );
      return true;
    }
    if (this.inExpressTrain) {
      const exRw = this.world.expressRailway;
      exRw.train.passengerDummy.visible = false;
      this.attachPlayerRigToTransitSeat(
        exRw.train.wagons[0],
        0.05,
        1.52,
        0.9,
        Math.PI / 2,
        !insideTransit
      );
      return true;
    }
    if (this.inCableCar) {
      const cc = this.world.cableCar;
      cc.trains.forEach((tr) => {
        tr.passengerDummy.visible = false;
      });
      const activeTrain = cc.trains[cc.activeTrainIdx];
      if (activeTrain) {
        this.attachPlayerRigToTransitSeat(
          activeTrain.carPivots[0],
          0.86,
          -3.18,
          1.35,
          -Math.PI / 2,
          !insideTransit
        );
      }
      return true;
    }
    return false;
  }

  private attachPlayerRigToVehicle(vehicle: VehicleInstance) {
    const rig = this.playerRig;
    rig.root.parent?.remove(rig.root);
    vehicle.bodyGroup.add(rig.root);
    rig.root.visible =
      !this.hideCharacter && !(vehicle.type === 'helicopter' && this.cameraMode === 'hood');
    rig.contactShadow.visible = false;
    rig.root.scale.setScalar(1.48);

    const cfg = VEHICLE_SEAT_CONFIG[vehicle.type];
    const isPillion = vehicle.hasNpcRider && Boolean(cfg && cfg.passengers.length > 0);
    const slot = isPillion
      ? cfg!.passengers[0]
      : cfg?.driver ?? { x: 0, y: 0.27, z: -0.06, yaw: 0, pose: 'moto_driver' as const };
    rig.root.position.set(slot.x, slot.y, slot.z);
    rig.root.rotation.set(0, slot.yaw ?? 0, 0);
    poseVehicleCharacterRig(rig, slot.pose);
  }

  private detachPlayerRigFromVehicle() {
    const rig = this.playerRig;
    rig.root.parent?.remove(rig.root);
    this.scene.add(rig.root);
    rig.root.scale.setScalar((rig.root.userData.baseScale as number) || CHARACTER_WORLD_SCALE);
    rig.contactShadow.visible = true;
    rig.root.rotation.set(0, this.playerYaw, 0);
    rig.leftArmPivot.rotation.set(0, 0, 0);
    rig.rightArmPivot.rotation.set(0, 0, 0);
    rig.leftElbowPivot.rotation.set(0, 0, 0);
    rig.rightElbowPivot.rotation.set(0, 0, 0);
    rig.leftLegPivot.rotation.set(0, 0, 0);
    rig.rightLegPivot.rotation.set(0, 0, 0);
    rig.leftKneePivot.rotation.set(0, 0, 0);
    rig.rightKneePivot.rotation.set(0, 0, 0);
  }

  public enterRemotePassenger(driverActor: RemotePlayerActor) {
    if (!driverActor.vehicleType || !driverActor.vehicleMesh || driverActor.passengerOfUid) {
      this.showNotification('Kendaraan teman sudah tidak aktif.');
      return;
    }
    const maxP = getVehicleMaxPassengers(driverActor.vehicleType);
    if (maxP <= 0) {
      this.showNotification('Kendaraan ini hanya untuk 1 pengemudi.');
      return;
    }
    const { firstFreeSeat } = this.getPassengerSeatsOnDriver(driverActor.uid, maxP);
    if (firstFreeSeat === null) {
      this.showNotification(`Kendaraan penuh! Maksimal ${maxP} penumpang bonceng (${maxP + 1} orang total).`);
      return;
    }

    this.cancelFishing();
    if (this.sittingBench) this.standUpFromBench();
    if (this.inTrain) this.exitTrain();
    if (this.inExpressTrain) this.exitExpressTrain();
    if (this.inCableCar) this.exitCableCar();
    if (this.inFerrisWheel || this.activeParkRide) this.exitParkRide();
    if (this.activeVehicle) this.exitVehicle();

    this.ridingDriverUid = driverActor.uid;
    this.ridingDriverName = driverActor.displayName;
    this.ridingSeatIndex = firstFreeSeat;

    const seatCfg = VEHICLE_SEAT_CONFIG[driverActor.vehicleType];
    if (!seatCfg || seatCfg.passengers.length === 0) {
      this.ridingDriverUid = null;
      this.showNotification('Kursi penumpang tidak tersedia pada kendaraan ini.');
      return;
    }
    const slot = seatCfg.passengers[Math.min(seatCfg.passengers.length - 1, firstFreeSeat)];
    const rig = this.playerRig;
    rig.root.parent?.remove(rig.root);
    driverActor.vehicleMesh.bodyGroup.add(rig.root);
    rig.contactShadow.visible = false;
    rig.root.scale.setScalar(1.48);
    rig.root.position.set(slot.x, slot.y, slot.z);
    rig.root.rotation.set(0, slot.yaw ?? 0, 0);
    rig.root.visible = !this.hideCharacter;
    poseVehicleCharacterRig(rig, slot.pose);

    const vName = VEHICLE_SPECS[driverActor.vehicleType]?.name || driverActor.vehicleType;
    this.playerPos.copy(driverActor.currentPos);
    this.playerYaw = driverActor.currentYaw;
    this.camYaw = driverActor.currentYaw;

    this.hudState.inVehicle = true;
    this.hudState.inBoat = false;
    this.hudState.inHelicopter = driverActor.vehicleType === 'helicopter';
    this.hudState.inBus = driverActor.vehicleType === 'bus' || driverActor.vehicleType === 'citybus';
    this.hudState.isPillion = true;
    this.hudState.ridingDriverName = driverActor.displayName;
    this.hudState.activeVehicleName = vName;
    this.hudState.passengerCount = firstFreeSeat + 1;
    this.hudState.maxPassengers = maxP;
    this.hudState.speedKmh = driverActor.speedKmh;

    soundSystem.playBikeBell();
    this.forcePresencePublish();
    this.showNotification(
      `Ikut bonceng ${driverActor.displayName} di ${vName} (Kursi #${firstFreeSeat + 1})! Supir: ${driverActor.displayName}. Tekan E untuk turun.`
    );
    this.emitHUD();
  }

  public exitPassengerRide(customNote?: string) {
    if (!this.ridingDriverUid) return;
    const driverActor = this.remotePlayers.get(this.ridingDriverUid);
    const vName = this.hudState.activeVehicleName || 'kendaraan';
    const basePos = driverActor ? driverActor.currentPos : this.playerPos;
    const yaw = driverActor ? driverActor.currentYaw : this.playerYaw;

    this.ridingDriverUid = null;
    this.ridingDriverName = '';
    this.ridingSeatIndex = 0;

    this.detachPlayerRigFromVehicle();
    const exitX = basePos.x + Math.cos(yaw) * 2.1;
    const exitZ = basePos.z - Math.sin(yaw) * 2.1;
    const groundY = this.getActiveGroundHeight(exitX, exitZ, basePos.y);
    this.playerPos.set(exitX, groundY, exitZ);
    this.playerYaw = yaw;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.root.visible = !this.hideCharacter;

    this.hudState.inVehicle = false;
    this.hudState.inBoat = false;
    this.hudState.inHelicopter = false;
    this.hudState.inBus = false;
    this.hudState.isPillion = false;
    this.hudState.ridingDriverName = null;
    this.hudState.activeVehicleName = '';
    this.hudState.passengerCount = 0;
    this.hudState.maxPassengers = 0;
    this.hudState.speedKmh = 0;

    this.forcePresencePublish();
    this.showNotification(customNote || `Turun dari boncengan ${vName}.`);
    this.emitHUD();
  }

  private disposeVehicleInstance(v: VehicleInstance) {
    if (v.group.parent) {
      v.group.parent.remove(v.group);
    }
    v.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
      }
    });
  }

  private syncChunkParkedVehicles(force = false) {
    if (this.worldMode !== 'adventure_city' || !this.world?.chunkManager) return;
    if (!force && this.chunkVehicleSyncTimer < 0.45) return;
    this.chunkVehicleSyncTimer = 0;

    const spawnRadius = this.isMobileDevice ? 95 : 140;
    const despawnRadius = this.isMobileDevice ? 120 : 170;
    const maxChunkVehicles = this.isMobileDevice ? 55 : 115;
    const px = this.playerPos.x;
    const pz = this.playerPos.z;

    const activeSlots = this.world.chunkManager.getActiveParkedVehicleSlots();
    const activeSlotSet = new Set<string>();
    for (let i = 0; i < activeSlots.length; i++) {
      activeSlotSet.add(activeSlots[i].id);
    }

    for (const [slotId, veh] of this.chunkParkedVehicles.entries()) {
      if (veh === this.activeVehicle || veh.awaitingAutoReturn) continue;
      const dist = Math.hypot(veh.group.position.x - px, veh.group.position.z - pz);
      if (!activeSlotSet.has(slotId) || dist > despawnRadius) {
        this.chunkParkedVehicles.delete(slotId);
        const idx = this.vehicles.indexOf(veh);
        if (idx >= 0) this.vehicles.splice(idx, 1);
        this.disposeVehicleInstance(veh);
      }
    }

    const nearbySlots: { slot: ChunkParkedVehicleSlot; distSq: number }[] = [];
    const spawnRadSq = spawnRadius * spawnRadius;
    for (let i = 0; i < activeSlots.length; i++) {
      const slot = activeSlots[i];
      if (this.chunkParkedVehicles.has(slot.id)) continue;
      const dx = slot.x - px;
      const dz = slot.z - pz;
      const distSq = dx * dx + dz * dz;
      if (distSq <= spawnRadSq) {
        nearbySlots.push({ slot, distSq });
      }
    }
    if (nearbySlots.length === 0) return;

    const getApproxHalfExtents = (vType: VehicleType, yaw: number) => {
      const isBike =
        vType === 'bicycle' ||
        vType === 'scooter' ||
        vType === 'cub' ||
        vType === 'motorbike' ||
        vType === 'street_naked' ||
        vType === 'motorsport';
      const isWaterCraft = vType === 'boat' || vType === 'jetski';
      const hw = isBike
        ? 0.52
        : isWaterCraft
          ? 1.05
          : vType === 'boxtruck'
            ? 1.24
            : vType === 'bus' || vType === 'citybus'
              ? 1.38
              : 1.12;
      const hd = isBike
        ? 1.12
        : isWaterCraft
          ? 2.35
          : vType === 'boxtruck'
            ? 3.02
            : vType === 'bus' || vType === 'citybus'
              ? 4.4
              : 2.46;
      const c = Math.abs(Math.cos(yaw));
      const s = Math.abs(Math.sin(yaw));
      return { rx: hw * c + hd * s, rz: hw * s + hd * c };
    };

    // Prioritize river boats & jetskis before regular street cars so city river boats are never culled by caps
    nearbySlots.sort((a, b) => {
      const aWater = a.slot.type === 'boat' || a.slot.type === 'jetski' ? 0 : 1;
      const bWater = b.slot.type === 'boat' || b.slot.type === 'jetski' ? 0 : 1;
      if (aWater !== bWater) return aWater - bWater;
      return a.distSq - b.distSq;
    });
    for (let i = 0; i < nearbySlots.length; i++) {
      if (this.chunkParkedVehicles.size >= maxChunkVehicles) break;
      const slot = nearbySlots[i].slot;
      const isWaterSlot = slot.type === 'boat' || slot.type === 'jetski';
      const ext = getApproxHalfExtents(slot.type, slot.rot);
      if (!isWaterSlot && this.isSpotBlockingDoorOrElevator(slot.x, slot.z, Math.max(ext.rx, ext.rz) * 0.45)) {
        continue;
      }
      let overlapsExisting = false;
      for (let vi = 0; vi < this.vehicles.length; vi++) {
        const other = this.vehicles[vi];
        if (!other.group.visible) continue;
        const oPos = other.group.position;
        if (Math.abs(oPos.x - slot.x) > 8 || Math.abs(oPos.z - slot.z) > 8) continue;
        const oExt = getApproxHalfExtents(other.type, other.group.rotation.y);
        if (
          Math.abs(oPos.x - slot.x) < ext.rx + oExt.rx + 0.4 &&
          Math.abs(oPos.z - slot.z) < ext.rz + oExt.rz + 0.4
        ) {
          overlapsExisting = true;
          break;
        }
      }
      if (overlapsExisting) continue;

      let spawnY = slot.y;
      if (isWaterSlot) {
        const wInfo = getWaterSurfaceAndDepth(slot.x, slot.z);
        if (!wInfo.inWater) continue;
        spawnY = wInfo.waterSurfaceY + 0.04;
      }

      const v = createVehicleMesh(slot.type, slot.color, slot.id, { hasNpcRider: false });
      v.chunkSlotKey = slot.id;
      v.homeOrigin = { x: slot.x, y: spawnY, z: slot.z, rot: slot.rot };
      v.group.position.set(slot.x, spawnY, slot.z);
      v.group.rotation.y = slot.rot;
      v.group.visible = true;
      this.adventureRoot.add(v.group);
      this.vehicles.push(v);
      this.chunkParkedVehicles.set(slot.id, v);
    }
  }

  public enterVehicle(vehicle: VehicleInstance, options?: { skipFare?: boolean }) {
    if (this.ridingDriverUid) {
      this.exitPassengerRide();
    }

    const spec = VEHICLE_SPECS[vehicle.type];
    if (vehicle.type === 'helicopter' && spec.price > 0 && !this.saveData.ownedVehicles.includes(vehicle.type)) {
      if (this.saveData.money < spec.price) {
        this.showNotification(
          `${spec.name} kendaraan berbayar! Butuh ${spec.price}$T untuk membeli & mengendarainya (Uangmu: ${this.saveData.money}$T).`
        );
        return;
      }
      this.saveData.money -= spec.price;
      this.saveData = unlockVehicleInSave(this.saveData, vehicle.type);
      this.hudState.money = this.saveData.money;
      this.hudState.ownedVehicles = [...this.saveData.ownedVehicles];
      this.syncVaultInBackground({ action: 'buy_vehicle', vehicleType: vehicle.type });
      soundSystem.playCashRegister();
      this.persistProgress(true);
    }

    if (vehicle.type === 'bus' && !options?.skipFare) {
      if (!this.tryPayTransitFare(TRANSIT_FARES.bus, 'Bus Kota')) {
        return;
      }
    }
    this.cancelFishing();
    if (this.sittingBench) {
      this.standUpFromBench();
    }

    vehicle.awaitingAutoReturn = false;
    vehicle.abandonedTimer = 0;
    if (vehicle.type !== 'bus' && vehicle.type !== 'helicopter') {
      if (vehicle.homeOrigin) {
        vehicle.boardOrigin = vehicle.homeOrigin;
      } else if (!vehicle.boardOrigin) {
        vehicle.boardOrigin = {
          x: vehicle.group.position.x,
          y: vehicle.group.position.y,
          z: vehicle.group.position.z,
          rot: vehicle.group.rotation.y,
        };
      }
    }

    const isOpenPassengerRide = this.isOpenPassengerRideVehicle(vehicle.type);

    this.activeVehicle = vehicle;
    this.playerBlockedTimer = 0;
    this.vehicleBlockedTimer = 0;
    if (this.hideCharacter) {
      this.camYaw = vehicle.group.rotation.y;
      this.camPitch = 0.05;
    }

    if (!vehicle.hasOpenCabin) {
      this.playerRig.root.visible = false;
      vehicle.driverDummy.visible = false;
      vehicle.passengerDummy.visible = false;
      this.hudState.isPillion = false;
    } else if (vehicle.hasNpcRider && isOpenPassengerRide) {
      // Keep original NPC driver in the driver seat and mount the player's own customized character on the passenger/pillion seat!
      vehicle.driverDummy.visible = true;
      vehicle.passengerDummy.visible = false;
      this.attachPlayerRigToVehicle(vehicle);
      this.hudState.isPillion = true;
      const vehKind =
        vehicle.type === 'bicycle'
          ? 'sepeda'
          : vehicle.type === 'colt_pickup' || vehicle.type === 'jeep_open' || vehicle.type === 'sedan_cabrio'
          ? 'mobil'
          : 'motor';
      this.showNotification(`Bonceng ${vehicle.name}! Supir asli tetap mengemudi, kamu ikut mengatur arah ${vehKind}.`);
    } else {
      // Mount player's exact customized character directly onto the open vehicle / cargo pickup / cabrio / jeep / helicopter!
      vehicle.driverDummy.visible = false;
      vehicle.passengerDummy.visible = false;
      this.attachPlayerRigToVehicle(vehicle);
      this.hudState.isPillion = false;
    }

    const isHeli = vehicle.type === 'helicopter';
    const maxP = getVehicleMaxPassengers(vehicle.type);
    this.hudState.inVehicle = true;
    this.hudState.inBoat = vehicle.type === 'boat';
    this.hudState.inHelicopter = isHeli;
    this.hudState.altitude = isHeli
      ? Math.max(
          0,
          Math.round(
            vehicle.group.position.y -
              this.getActiveGroundHeight(vehicle.group.position.x, vehicle.group.position.z, vehicle.group.position.y)
          )
        )
      : 0;
    this.hudState.inBus = vehicle.type === 'bus';
    this.hudState.ridingDriverName = null;
    this.hudState.maxPassengers = maxP;
    this.hudState.passengerCount = this.localPlayerUid
      ? this.getPassengerSeatsOnDriver(this.localPlayerUid, maxP).count
      : 0;
    this.hudState.activeVehicleName = vehicle.name;
    this.hudState.fuel = vehicle.type === 'bicycle' || vehicle.type === 'skateboard' ? 100 : Math.round(vehicle.fuel);
    this.hudState.vehicleHealth = Math.round(vehicle.health);
    this.skateOllieOffset = 0;
    this.skateOllieVel = 0;
    this.camYaw = vehicle.group.rotation.y;
    if (vehicle.type === 'bicycle' || vehicle.type === 'skateboard') {
      soundSystem.stopEngine();
      soundSystem.stopHelicopterRotor();
      soundSystem.playBikeBell();
    } else if (isHeli) {
      soundSystem.stopEngine();
      soundSystem.startHelicopterRotor();
    } else {
      soundSystem.stopHelicopterRotor();
      soundSystem.startEngine();
    }
    if (isHeli) {
      this.showNotification('Terbang Helikopter! Space/R Naik · Shift/Q Turun · WASD Terbang & Belok · E Turun saat rendah.');
    } else if (vehicle.type === 'skateboard') {
      this.showNotification(
        'Memakai Skateboard Gratis! WASD meluncur bebas di jalan raya atau arena · Space lompat Ollie · E turun.'
      );
    } else if (vehicle.type === 'boat') {
      this.showNotification('Naik Perahu (Gratis)! Gunakan WASD untuk berkeliling sungai & danau · F untuk memancing · E turun.');
    } else if (vehicle.type === 'bus' && !options?.skipFare) {
      this.showNotification(`Naik Bus Kota (-${TRANSIT_FARES.bus}$T)! Tekan tombol Tujuan Bus untuk langsung ke kota/lokasi tujuan.`);
    } else if (maxP > 0 && !vehicle.hasNpcRider) {
      this.showNotification(
        `Mengemudikan ${vehicle.name}! Kamu supir pertama · Hingga ${maxP} teman bisa ikut naik bonceng (Tekan E dekat kendaraanmu).`
      );
    }
    if (vehicle.group.parent !== this.scene) {
      this.scene.add(vehicle.group);
    }
    this.advanceMission('m_drive', 1);
    this.completeTutorialStep('drive');
    this.forcePresencePublish();
    this.emitHUD();
  }

  public exitVehicle() {
    if (!this.activeVehicle) return;
    const v = this.activeVehicle;
    this.skateOllieOffset = 0;
    this.skateOllieVel = 0;
    if (v.type === 'helicopter') {
      const gY = this.getActiveGroundHeight(v.group.position.x, v.group.position.z, v.group.position.y);
      if (v.group.position.y - gY > 4.5) {
        this.showNotification('Terlalu tinggi! Turunkan helikopter (Shift / Q) lebih dekat ke tanah untuk keluar.');
        return;
      }
      v.group.position.y = gY;
      v.verticalSpeed = 0;
      v.bodyGroup.rotation.set(0, 0, 0);
    }

    this.cancelFishing();
    this.playerBlockedTimer = 0;
    this.vehicleBlockedTimer = 0;
    v.speed = 0;
    this.updateVehicleLighting(v, Boolean(this.lastIsNight), false, true, 0, false, true);

    if (v.hasOpenCabin) {
      this.detachPlayerRigFromVehicle();
    }

    const isOpenPassengerRide = this.isOpenPassengerRideVehicle(v.type);

    if (v.hasOpenCabin && v.hasNpcRider && isOpenPassengerRide) {
      v.passengerDummy.visible = false;
      v.driverDummy.visible = true;
      const npcEntry = this.npcCars.find((c) => c.vehicle === v);
      if (npcEntry) {
        npcEntry.resumeCooldown = 2.2;
        if (!npcEntry.isDynamicOuter && (Math.abs(v.group.position.x) > 122 || Math.abs(v.group.position.z) > 122)) {
          npcEntry.isDynamicOuter = true;
          npcEntry.segAx = undefined;
        } else if (npcEntry.loopWaypoints && npcEntry.loopWaypoints.length > 0) {
          let bestIdx = 0;
          let bestD = Infinity;
          npcEntry.loopWaypoints.forEach((wp, i) => {
            const d = Math.hypot(wp[0] - v.group.position.x, wp[1] - v.group.position.z);
            if (d < bestD) {
              bestD = d;
              bestIdx = i;
            }
          });
          npcEntry.loopIdx = bestIdx;
        }
      }
    } else {
      v.driverDummy.visible = false;
      v.passengerDummy.visible = false;
    }

    soundSystem.stopEngine();
    soundSystem.stopHelicopterRotor();

    const angle = v.group.rotation.y;
    const exitSideOffset = v.type === 'helicopter' ? v.halfWidth + 1.55 : v.halfWidth + 1.15;
    let targetX = v.group.position.x + Math.cos(angle) * exitSideOffset;
    let targetZ = v.group.position.z - Math.sin(angle) * exitSideOffset;

    // If disembarking a boat or jetski near a pier or shoreline, step neatly onto dry land/pier
    if (v.type === 'boat' || v.type === 'jetski') {
      for (const rad of [2.4, 4.0, 5.8, 7.6, 9.4]) {
        let foundDry = false;
        for (let a = 0; a < 12; a++) {
          const ang = angle + (a / 12) * Math.PI * 2;
          const tx = v.group.position.x + Math.cos(ang) * rad;
          const tz = v.group.position.z + Math.sin(ang) * rad;
          const gy = this.world.getGroundHeight(tx, tz);
          const wInfo = getWaterSurfaceAndDepth(tx, tz);
          if ((!wInfo.inWater || gy > wInfo.waterSurfaceY + 0.22) && !this.checkCollision(tx, tz, 0.55)) {
            targetX = tx;
            targetZ = tz;
            foundDry = true;
            break;
          }
        }
        if (foundDry) break;
      }
    }

    const groundY = this.getActiveGroundHeight(targetX, targetZ);

    this.playerPos.set(targetX, groundY, targetZ);
    this.playerYaw = angle;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.restoreHiddenCockpitTargets();
    this.cockpitSystem?.hide();
    this.playerRig.root.visible = !this.hideCharacter;

    const targetRoot = this.worldMode === 'personal_city' ? this.personalCityRoot : this.adventureRoot;
    if (v.group.parent !== targetRoot) {
      targetRoot.add(v.group);
    }

    this.activeVehicle = null;
    if (
      this.worldMode === 'adventure_city' &&
      v.type !== 'bus' &&
      v.type !== 'helicopter' &&
      (v.homeOrigin || v.boardOrigin) &&
      !(isOpenPassengerRide && v.isNpcTraffic && v.hasNpcRider)
    ) {
      v.awaitingAutoReturn = true;
      v.abandonedTimer = 20;
    }
    this.hudState.inVehicle = false;
    this.hudState.inBoat = false;
    this.hudState.inHelicopter = false;
    this.hudState.altitude = 0;
    this.hudState.inBus = false;
    this.hudState.isPillion = false;
    this.hudState.ridingDriverName = null;
    this.hudState.passengerCount = 0;
    this.hudState.maxPassengers = 0;
    this.hudState.speedKmh = 0;
    this.forcePresencePublish();
    this.emitHUD();
  }

  private updateAbandonedVehicles(dt: number) {
    for (let i = 0; i < this.vehicles.length; i++) {
      const veh = this.vehicles[i];
      if (veh === this.activeVehicle) continue;

      // Smoothly spool down parked helicopter rotors after pilot exits
      if (veh.type === 'helicopter' && (veh.rotorRpm ?? 0) > 0.005) {
        veh.rotorRpm = THREE.MathUtils.damp(veh.rotorRpm ?? 0, 0, 1.35, dt);
        if (veh.rotorRpm < 0.01) veh.rotorRpm = 0;
        if (veh.mainRotorPivot) veh.mainRotorPivot.rotation.y += (veh.rotorRpm * 24) * dt;
        if (veh.tailRotorPivot) veh.tailRotorPivot.rotation.x += (veh.rotorRpm * 38) * dt;
        if (veh.rotorBlurDisc) {
          const blurOp = THREE.MathUtils.clamp((veh.rotorRpm - 0.45) * 1.4, 0, 0.72);
          veh.rotorBlurDisc.visible = blurOp > 0.02;
          (veh.rotorBlurDisc.material as THREE.MeshBasicMaterial).opacity = blurOp;
        }
      }

      const orig = veh.homeOrigin ?? veh.boardOrigin;
      if (!veh.awaitingAutoReturn || !orig) continue;
      veh.abandonedTimer = (veh.abandonedTimer ?? 20) - dt;
      const distSqFromPlayer =
        (veh.group.position.x - this.playerPos.x) * (veh.group.position.x - this.playerPos.x) +
        (veh.group.position.z - this.playerPos.z) * (veh.group.position.z - this.playerPos.z);
      const playerLeftFar = distSqFromPlayer > 135 * 135;
      if (veh.abandonedTimer <= 0 || playerLeftFar) {
        veh.group.position.set(orig.x, orig.y, orig.z);
        veh.group.rotation.y = orig.rot;
        if (veh.type !== 'boat' && veh.type !== 'jetski' && veh.type !== 'helicopter') {
          const origSlope = this.computeRoadSlopeAlignment(orig.x, orig.z, orig.y, orig.rot, veh.halfLength, veh.halfWidth);
          veh.group.position.y = origSlope.supportY;
          veh.group.rotation.x = origSlope.pitch;
          veh.group.rotation.z = origSlope.roll;
        } else {
          veh.group.rotation.x = 0;
          veh.group.rotation.z = 0;
        }
        veh.bodyGroup.rotation.set(0, 0, 0);
        veh.speed = 0;
        veh.steering = 0;
        veh.awaitingAutoReturn = false;
        veh.abandonedTimer = 0;
        veh.boardOrigin = undefined;
        if (veh.isNpcTraffic) {
          veh.driverDummy.visible = Boolean(veh.hadNpcDriverDummy);
          const npcEntry = this.npcCars.find((c) => c.vehicle === veh);
          if (npcEntry) {
            npcEntry.resumeCooldown = 1.5;
            npcEntry.dropState = 'none';
            npcEntry.dropOffset = 0;
            npcEntry.avoidOffset = 0;
            npcEntry.segAx = undefined;
          }
        }
        if (!playerLeftFar) {
          this.showNotification(`${veh.name} otomatis kembali ke posisi asalnya.`);
        }
      }
    }
  }

  private findFishingSpot(
    x: number,
    z: number
  ): { bobX: number; bobZ: number; yaw: number; waterY: number; fromBoat: boolean } | null {
    // 1. Fishing directly while seated aboard a Fishing Boat on any lake or river!
    if (this.activeVehicle && this.activeVehicle.type === 'boat') {
      const hdg = this.activeVehicle.group.rotation.y;
      const castAngles = [hdg - 1.15, hdg + 1.15, hdg, hdg + Math.PI];
      for (const ang of castAngles) {
        const bx = x + Math.sin(ang) * 4.8;
        const bz = z + Math.cos(ang) * 4.8;
        const wCast = getWaterSurfaceAndDepth(bx, bz);
        if (wCast.inWater) {
          return { bobX: bx, bobZ: bz, yaw: ang, waterY: wCast.waterSurfaceY + 0.08, fromBoat: true };
        }
      }
      const wHere = getWaterSurfaceAndDepth(x, z);
      return {
        bobX: x + Math.sin(hdg - 1.15) * 3.2,
        bobZ: z + Math.cos(hdg - 1.15) * 3.2,
        yaw: hdg - 1.15,
        waterY: (wHere.inWater ? wHere.waterSurfaceY : WATER_SURFACE_Y) + 0.08,
        fromBoat: true,
      };
    }

    if (this.activeVehicle || this.playerPos.y > 3.2) {
      return null;
    }

    // 2. Standing along ANY riverbank (including recessed small city rivers), lake shore, pier, or procedural lake!
    let best: { bobX: number; bobZ: number; yaw: number; waterY: number; score: number } | null = null;
    for (const rad of [3.4, 5.8, 8.6, 11.4]) {
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const tx = x + Math.sin(ang) * rad;
        const tz = z + Math.cos(ang) * rad;
        const wProbe = getWaterSurfaceAndDepth(tx, tz);
        if (wProbe.inWater) {
          let angDiff = ang - this.playerYaw;
          while (angDiff > Math.PI) angDiff -= Math.PI * 2;
          while (angDiff < -Math.PI) angDiff += Math.PI * 2;
          const score = rad + Math.abs(angDiff) * 1.4;
          if (!best || score < best.score) {
            const castDist = Math.max(4.6, rad + 1.2);
            const bx = x + Math.sin(ang) * castDist;
            const bz = z + Math.cos(ang) * castDist;
            const wCast = getWaterSurfaceAndDepth(bx, bz);
            best = {
              bobX: wCast.inWater ? bx : tx,
              bobZ: wCast.inWater ? bz : tz,
              yaw: ang,
              waterY: (wCast.inWater ? wCast.waterSurfaceY : wProbe.waterSurfaceY) + 0.08,
              score,
            };
          }
        }
      }
      if (best) break;
    }

    if (best) {
      return { bobX: best.bobX, bobZ: best.bobZ, yaw: best.yaw, waterY: best.waterY, fromBoat: false };
    }
    return null;
  }

  public setFishingPullHeld(held: boolean) {
    if (!held) {
      if (this.fishingPullHeld) {
        this.fishingPullHeld = false;
        this.hudState.fishingPulling = false;
        this.emitHUD();
      }
      return;
    }
    if (!this.hudState.started || this.hudState.paused) return;
    if (this.hudState.fishingState !== 'biting') return;
    if (!this.fishingPullHeld) {
      this.fishingPullHeld = true;
      this.hudState.fishingPulling = true;
      soundSystem.playReelClick(this.fishingTension / 100);
      this.emitHUD();
    }
  }

  private rollCatchableFish(): FishItem {
    // Weighted fish size distribution from Kecil (0.25kg) up to Jumbo (~½ person, 5%) & rare Super Besar (human-sized, 1.5%)
    const totalWeight = FISH_SIZE_TIERS.reduce((sum, t) => sum + t.weight, 0);
    let sizePick = Math.random() * totalWeight;
    let tier = FISH_SIZE_TIERS[0];
    for (let i = 0; i < FISH_SIZE_TIERS.length; i++) {
      sizePick -= FISH_SIZE_TIERS[i].weight;
      if (sizePick <= 0) {
        tier = FISH_SIZE_TIERS[i];
        break;
      }
    }

    // Super Besar (seukuran orang) is an ultra-rare trophy catch — bias heavily toward Rare/Epic/Legendary species!
    const roll = Math.random();
    let template = FISH_CATALOG[0];
    if (tier.size === 'Super Besar') {
      if (roll > 0.45) template = FISH_CATALOG[4]; // 55% Mythic Koi (4,200$T!)
      else if (roll > 0.14) template = FISH_CATALOG[3]; // 31% Golden Carp (1,800$T!)
      else template = FISH_CATALOG[2]; // 14% Catfish (1,020$T!)
    } else if (tier.size === 'Jumbo') {
      if (roll > 0.80) template = FISH_CATALOG[4];
      else if (roll > 0.56) template = FISH_CATALOG[3];
      else if (roll > 0.30) template = FISH_CATALOG[2];
      else if (roll > 0.10) template = FISH_CATALOG[1];
    } else {
      if (roll > 0.92) template = FISH_CATALOG[4];
      else if (roll > 0.76) template = FISH_CATALOG[3];
      else if (roll > 0.52) template = FISH_CATALOG[2];
      else if (roll > 0.25) template = FISH_CATALOG[1];
    }

    const weight = Number((tier.minKg + Math.random() * (tier.maxKg - tier.minKg)).toFixed(2));
    const finalPrice = getFishSizePrice(template.price, tier.size);
    return {
      id: `fish_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      name: template.name,
      rarity: template.rarity,
      size: tier.size,
      price: finalPrice,
      color: template.color,
      weight,
    };
  }

  private pickRandomFishDragTarget(forceSurge = false) {
    const fwdX = Math.sin(this.playerYaw);
    const fwdZ = Math.cos(this.playerYaw);
    const rightX = Math.cos(this.playerYaw);
    const rightZ = -Math.sin(this.playerYaw);

    // Pick a lively random lateral & outward direction in the water like a real fighting fish
    const prevSideSign = this.fishingPullDir === 'left' ? -1 : this.fishingPullDir === 'right' ? 1 : 0;
    const flipChance = prevSideSign !== 0 ? 0.72 : 0.5;
    const sideSign = prevSideSign !== 0 ? (Math.random() < flipChance ? -prevSideSign : prevSideSign) : Math.random() < 0.5 ? -1 : 1;
    const sideDist = 1.15 + Math.random() * 1.95;
    const depthDist = -0.35 + Math.random() * 2.05;

    let tx = this.fishingCastOrigin.x + rightX * sideSign * sideDist + fwdX * depthDist;
    let tz = this.fishingCastOrigin.z + rightZ * sideSign * sideDist + fwdZ * depthDist;

    // Keep the struggling bobber safely inside water (try damped radii if near bank/pier)
    if (!getWaterSurfaceAndDepth(tx, tz).inWater) {
      const tx2 = THREE.MathUtils.lerp(this.fishingCastOrigin.x, tx, 0.52);
      const tz2 = THREE.MathUtils.lerp(this.fishingCastOrigin.z, tz, 0.52);
      if (getWaterSurfaceAndDepth(tx2, tz2).inWater) {
        tx = tx2;
        tz = tz2;
      } else {
        tx = this.fishingCastOrigin.x + rightX * sideSign * 0.55;
        tz = this.fishingCastOrigin.z + rightZ * sideSign * 0.55;
      }
    }

    this.fishingBobberTarget.set(tx, this.fishingWaterY, tz);
    this.fishingPullDir = sideDist > 0.7 ? (sideSign < 0 ? 'left' : 'right') : 'away';
    this.fishingFishMoveTimer = 0.55 + Math.random() * 0.72;

    if (forceSurge || Math.random() < 0.44) {
      this.fishingFishSurgeTimer = 0.52 + Math.random() * 0.55;
      soundSystem.playSplash();
      this.fishingVisuals?.triggerBurstSplash(this.fishingBobberPos.x, this.fishingWaterY, this.fishingBobberPos.z, false);
    }
  }

  private getRodTipWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.playerRig.root.updateMatrixWorld(true);
    const tipObj = this.playerRig.fishingRod.getObjectByName('fishingRodTip');
    if (tipObj) {
      tipObj.getWorldPosition(out);
      return out;
    }
    this.playerRig.fishingRod.getWorldPosition(out);
    out.y += 1.0;
    return out;
  }

  public triggerFishingAction() {
    if (!this.hudState.started || this.hudState.paused) return;
    if (this.inTrain || this.inExpressTrain || this.inCableCar) {
      this.showNotification('Turun terlebih dahulu untuk memancing!');
      return;
    }
    if (this.activeVehicle && this.activeVehicle.type !== 'boat') {
      this.showNotification('Keluar dari kendaraan atau naik Perahu Mancing untuk memancing!');
      return;
    }

    if (this.hudState.fishingState === 'biting') {
      // Hold-to-pull is required; brief tap gives clear feedback
      this.showNotification('Tahan tombol TARIK (atau tahan F) untuk menarik ikan!');
      return;
    }

    if (this.hudState.fishingState !== 'idle') {
      this.cancelFishing();
      return;
    }

    const actorPos = this.activeVehicle ? this.activeVehicle.group.position : this.playerPos;
    const spot = this.findFishingSpot(actorPos.x, actorPos.z);
    if (!spot) {
      this.showNotification('Berjalanlah ke tepi sungai, danau, dermaga, atau naik Perahu Mancing!');
      return;
    }

    this.fishingWaterY = spot.waterY;
    this.fishingCastOrigin.set(spot.bobX, spot.waterY, spot.bobZ);
    this.fishingBobberPos.set(spot.bobX, spot.waterY, spot.bobZ);
    this.fishingBobberTarget.set(spot.bobX, spot.waterY, spot.bobZ);
    this.fishingPullHeld = false;
    this.fishingProgress = 0;
    this.fishingTension = 0;
    this.fishingFishSurgeTimer = 0;
    this.fishingPullDir = 'center';
    this.pendingCaughtFish = null;
    this.fishingCatchAnimTimer = 0;

    if (spot.fromBoat && this.activeVehicle) {
      this.activeVehicle.speed = 0;
      this.playerRig.fishingRod.visible = true;
      this.playerRig.torso.rotation.x = 0;
      // True right arm (-X = leftArmPivot) holds the rod; true left arm (+X = rightArmPivot) rests at side
      this.playerRig.leftArmPivot.rotation.set(-0.42, 0.22, -0.12);
      this.playerRig.leftElbowPivot.rotation.set(-0.82, 0, 0);
      this.playerRig.rightArmPivot.rotation.set(-0.08, 0, 0.16);
      this.playerRig.rightElbowPivot.rotation.set(-0.18, 0, 0);
      const waitTheta = Math.PI / 2 - THREE.MathUtils.degToRad(10);
      this.playerRig.fishingRod.rotation.set(
        waitTheta - (-0.42 - 0.82 + Math.PI * 0.34),
        0,
        0
      );
      this.playerRig.bobber.position.set(spot.bobX, spot.waterY, spot.bobZ);
      this.playerRig.bobber.visible = true;
    } else {
      this.playerYaw = spot.yaw;
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.fishingRod.visible = true;
      this.playerRig.torso.rotation.x = 0;
      // True right arm (-X = leftArmPivot) holds the rod; true left arm (+X = rightArmPivot) rests at side
      this.playerRig.leftArmPivot.rotation.set(-0.36, 0.05, -0.12);
      this.playerRig.leftElbowPivot.rotation.set(-0.78, 0, 0);
      this.playerRig.rightArmPivot.rotation.set(-0.08, 0, 0.16);
      this.playerRig.rightElbowPivot.rotation.set(-0.18, 0, 0);
      const waitTheta = Math.PI / 2 - THREE.MathUtils.degToRad(10);
      this.playerRig.fishingRod.rotation.set(
        waitTheta - (-0.36 - 0.78 + Math.PI * 0.34),
        0,
        0
      );
      this.playerRig.bobber.position.set(spot.bobX, spot.waterY, spot.bobZ);
      this.playerRig.bobber.visible = true;
    }

    this.fishingVisuals?.hideAll();
    this.fishingVisuals?.triggerBurstSplash(spot.bobX, spot.waterY, spot.bobZ, false);
    soundSystem.playSplash();
    this.hudState.fishingState = 'waiting';
    this.hudState.fishingProgress = 0;
    this.hudState.fishingTension = 0;
    this.hudState.fishingPulling = false;
    this.hudState.fishingFishSurging = false;
    this.hudState.fishingPullDir = 'center';
    this.hudState.lastCaughtFish = null;
    this.fishingTimer = 2.4 + Math.random() * 2.2;
    this.emitHUD();
  }

  private catchFishNow() {
    const caught = this.pendingCaughtFish || this.rollCatchableFish();
    this.pendingCaughtFish = null;

    this.saveData.inventory.push(caught);
    this.saveData.totalFishCaught += 1;
    saveGameData(this.saveData);

    // Keep rod & line visible so the 3D fish launches out of the water and dangles wiggling on the hook!
    this.fishingPullHeld = false;
    this.fishingFishSurgeTimer = 0;
    this.fishingCatchAnimTimer = 0.001;
    this.fishingCatchLaunchStart.copy(this.fishingBobberPos);
    this.fishingCatchPendulumX = 0.18;
    this.fishingCatchPendulumZ = (Math.random() < 0.5 ? -1 : 1) * 0.34;
    this.fishingCatchPendulumVelX = 2.4;
    this.fishingCatchPendulumVelZ = (Math.random() < 0.5 ? -1 : 1) * 4.2;

    this.fishingVisuals?.setFishAppearance(caught.color, caught.size || 'Sedang', caught.weight);
    this.fishingVisuals?.triggerBurstSplash(
      this.fishingBobberPos.x,
      this.fishingWaterY,
      this.fishingBobberPos.z,
      true
    );
    soundSystem.playSplash();

    this.hudState.fishingState = 'caught';
    this.hudState.fishingProgress = 100;
    this.hudState.fishingTension = 0;
    this.hudState.fishingPulling = false;
    this.hudState.fishingFishSurging = false;
    this.hudState.fishingPullDir = 'center';
    this.hudState.lastCaughtFish = caught;
    this.hudState.inventory = [...this.saveData.inventory];

    if (
      this.activeCourierJob &&
      this.activeCourierJob.jobKind === 'fresh_fish' &&
      !this.activeCourierJob.pickedUp &&
      this.activeCourierJob.requiredFishRarity === caught.rarity
    ) {
      this.activeCourierJob.pickedUp = true;
      this.hudState.activeCourierJob = { ...this.activeCourierJob };
      soundSystem.playBikeBell();
      this.showNotification(
        `🐟 Tangkapan ${caught.name} cocok dengan pesanan kurir! Antar ke ${this.activeCourierJob.dropoffLabel} (+${this.activeCourierJob.reward}$T).`
      );
    } else {
      soundSystem.playMissionComplete();
      if (caught.size === 'Super Besar') {
        this.showNotification(
          `🏆 IKAN LANGKA SUPER BESAR! ${caught.name} [Seukuran Orang] (${caught.weight} kg) senilai ${caught.price}$T!`
        );
      } else if (caught.size === 'Jumbo') {
        this.showNotification(
          `🐟 Mantap! Menangkap ${caught.name} [Jumbo ~½ Orang] (${caught.weight} kg) senilai ${caught.price}$T!`
        );
      } else {
        this.showNotification(`Berhasil menangkap ${caught.name} [${caught.size}] (${caught.weight} kg) senilai ${caught.price}$T!`);
      }
    }

    this.advanceMission('m_fish3', 1);
    const catchXp = caught.size === 'Super Besar' ? 65 : caught.size === 'Jumbo' ? 35 : 18;
    this.gainXp(catchXp);
    this.completeTutorialStep('work');
    this.emitHUD();
  }

  public sellFishById(fishId: string) {
    const idx = this.saveData.inventory.findIndex((f) => f.id === fishId);
    if (idx === -1) return;
    const [fish] = this.saveData.inventory.splice(idx, 1);
    this.saveData.money += fish.price;
    this.hudState.money = this.saveData.money;
    this.hudState.inventory = [...this.saveData.inventory];
    this.syncVaultInBackground({
      action: 'claim_fish_sale',
      items: [{ rarity: fish.rarity, size: fish.size || 'Sedang' }],
    });
    soundSystem.playCashRegister();
    this.showNotification(`Menjual ${fish.name} [${fish.size || 'Sedang'}] seharga +${fish.price}$T!`);
    this.advanceMission('m_sell_fish', 1);
    this.gainXp(12);
    this.completeTutorialStep('work');
    this.completeTutorialStep('earn');
    this.persistProgress(false);
    this.emitHUD();
  }

  public sellAllFish() {
    if (this.saveData.inventory.length === 0) {
      this.showNotification('Belum ada ikan di tas untuk dijual!');
      return;
    }
    const itemsForVault = this.saveData.inventory.map((f) => ({
      rarity: f.rarity,
      size: f.size || 'Sedang',
    }));
    const totalEarned = this.saveData.inventory.reduce((acc, f) => acc + f.price, 0);
    const count = this.saveData.inventory.length;
    this.saveData.money += totalEarned;
    this.saveData.inventory = [];
    this.hudState.money = this.saveData.money;
    this.hudState.inventory = [];
    this.syncVaultInBackground({ action: 'claim_fish_sale', items: itemsForVault });
    soundSystem.playCashRegister();
    this.showNotification(`Terjual semua ${count} ekor ikan seharga +${totalEarned}$T!`);
    this.advanceMission('m_sell_fish', 1);
    this.gainXp(Math.min(80, count * 10));
    this.completeTutorialStep('work');
    this.completeTutorialStep('earn');
    this.persistProgress(true);
    this.emitHUD();
  }

  private cancelFishing() {
    this.fishingPullHeld = false;
    this.fishingProgress = 0;
    this.fishingTension = 0;
    this.fishingFishSurgeTimer = 0;
    this.fishingCatchAnimTimer = 0;
    this.fishingRodBendForward = 0;
    this.fishingRodBendSide = 0;
    this.pendingCaughtFish = null;
    this.fishingPullDir = 'center';
    applyFishingRodBend(this.playerRig.fishingRod, 0, 0);
    this.playerRig.fishingRod.rotation.set(0, 0, 0);
    this.playerRig.fishingRod.visible = false;
    this.playerRig.bobber.visible = false;
    this.fishingVisuals?.hideAll();
    this.playerRig.torso.rotation.x = 0;
    if (this.activeVehicle?.type === 'boat') {
      this.playerRig.rightArmPivot.rotation.set(-0.52, 0, 0.12);
      this.playerRig.rightElbowPivot.rotation.set(-0.45, 0, 0);
      this.playerRig.leftArmPivot.rotation.set(-0.52, 0, -0.12);
      this.playerRig.leftElbowPivot.rotation.set(-0.45, 0, 0);
    } else {
      this.playerRig.rightArmPivot.rotation.set(0, 0, 0);
      this.playerRig.rightElbowPivot.rotation.set(0, 0, 0);
      this.playerRig.leftArmPivot.rotation.set(0, 0, 0);
      this.playerRig.leftElbowPivot.rotation.set(0, 0, 0);
    }
    this.hudState.fishingState = 'idle';
    this.hudState.fishingProgress = 0;
    this.hudState.fishingTension = 0;
    this.hudState.fishingPulling = false;
    this.hudState.fishingFishSurging = false;
    this.hudState.fishingPullDir = 'center';
    this.emitHUD();
  }

  private advanceMission(missionId: string, amount: number) {
    const m = this.missions.find((item) => item.id === missionId);
    if (!m || m.completed) return;
    const isSpecialCat = m.category === 'service' || m.category === 'property';
    if (!this.saveData.missionsActive && !isSpecialCat) return;

    m.progress = Math.min(m.goal, m.progress + amount);
    if (m.progress >= m.goal) {
      m.completed = true;
      if (!this.saveData.completedMissions.includes(m.id)) {
        this.saveData.completedMissions.push(m.id);
      }
      this.saveData.money += m.reward;
      this.hudState.money = this.saveData.money;
      const nextActive = this.saveData.missionsActive ? this.getFirstIncompleteMission() : null;
      this.hudState.activeMission = nextActive;
      this.hudState.activeMissionTimeLeft =
        nextActive?.timeLimitSec !== undefined
          ? Math.ceil(nextActive.timeLeftSec ?? nextActive.timeLimitSec)
          : null;
      this.syncVaultInBackground({ action: 'claim_mission', missionId: m.id });
      this.gainXp(45);
      this.completeTutorialStep('work');
      this.completeTutorialStep('earn');
      this.persistProgress(true);
      soundSystem.playMissionComplete();
      this.showNotification(`Misi Selesai: ${m.title}! Hadiah +${m.reward}$T`);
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
      if (!this.isVehicleInActiveWorld(v)) continue;
      const d = Math.hypot(v.group.position.x - x, v.group.position.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }
    return best;
  }

  private findNearestZone(x: number, z: number, y = this.playerPos.y): InteractZone | null {
    const zones = this.getActiveInteractZones();
    let best: InteractZone | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < zones.length; i++) {
      const zItem = zones[i];
      if (zItem.y !== undefined && Math.abs(zItem.y - y) > 2.6) continue;
      const d = Math.hypot(zItem.x - x, zItem.z - z);
      if (d <= zItem.radius && d < bestDist) {
        bestDist = d;
        best = zItem;
      }
    }
    return best;
  }

  private checkCollision(
    x: number,
    z: number,
    radius: number,
    escapeOrigin?: { x: number; z: number },
    currentY?: number
  ): boolean {
    // One-way interior escape for trapped vehicles:
    // - Outside moving INWARD -> walls are 100% solid (cannot penetrate into buildings)
    // - Inside a house/building (or wedged in a wall) moving OUTWARD -> can pass cleanly out through the wall!
    let insideRoomCenter: { x: number; z: number } | null = null;
    if (escapeOrigin) {
      const interiors = this.getActiveInteriors();
      for (let r = 0; r < interiors.length; r++) {
        const room = interiors[r];
        if (
          currentY !== undefined &&
          (currentY < (room.floorY ?? 0) - 0.6 || currentY > room.ceilingY + 0.3)
        ) {
          continue;
        }
        if (
          escapeOrigin.x >= room.minX - 0.85 &&
          escapeOrigin.x <= room.maxX + 0.85 &&
          escapeOrigin.z >= room.minZ - 0.85 &&
          escapeOrigin.z <= room.maxZ + 0.85
        ) {
          insideRoomCenter = {
            x: (room.minX + room.maxX) * 0.5,
            z: (room.minZ + room.maxZ) * 0.5,
          };
          break;
        }
      }
    }

    // Infinite open-world: only solid buildings, walls, trees, rocks, and closed crossing barriers collide!
    const activeColliders = this.getActiveColliders();
    for (let i = 0; i < activeColliders.length; i++) {
      const box = activeColliders[i];
      if (currentY !== undefined) {
        if (box.minY !== undefined && currentY + 1.85 <= box.minY + 0.08) continue;
        if (box.maxY !== undefined && currentY >= box.maxY - 0.12) continue;
      }
      if (
        x + radius > box.minX &&
        x - radius < box.maxX &&
        z + radius > box.minZ &&
        z - radius < box.maxZ
      ) {
        if (box.tag === 'tree' || box.tag === 'rock' || box.tag === 'station_pillar') {
          const cx = (box.minX + box.maxX) * 0.5;
          const cz = (box.minZ + box.maxZ) * 0.5;
          const halfExtent = Math.max(box.maxX - box.minX, box.maxZ - box.minZ) * 0.5;
          const dx = x - cx;
          const dz = z - cz;
          const rSum = halfExtent + radius;
          if (dx * dx + dz * dz >= rSum * rSum) {
            continue;
          }
        }

        // One-way exit check for trapped vehicles inside houses or wedged inside walls
        if (
          escapeOrigin &&
          (box.tag === 'house_wall' ||
            box.tag === 'building_wall' ||
            box.tag === 'yard_fence' ||
            box.tag === 'building' ||
            box.tag === 'rural_building')
        ) {
          if (insideRoomCenter) {
            const origDistSq =
              (escapeOrigin.x - insideRoomCenter.x) * (escapeOrigin.x - insideRoomCenter.x) +
              (escapeOrigin.z - insideRoomCenter.z) * (escapeOrigin.z - insideRoomCenter.z);
            const nextDistSq =
              (x - insideRoomCenter.x) * (x - insideRoomCenter.x) +
              (z - insideRoomCenter.z) * (z - insideRoomCenter.z);
            if (nextDistSq > origDistSq + 0.0004) {
              continue;
            }
          }
          // If the vehicle origin is ALREADY overlapping this wall/building box, allow driving outward away from box center
          const originOverlapsBox =
            escapeOrigin.x + radius > box.minX &&
            escapeOrigin.x - radius < box.maxX &&
            escapeOrigin.z + radius > box.minZ &&
            escapeOrigin.z - radius < box.maxZ;
          if (originOverlapsBox) {
            const bcx = (box.minX + box.maxX) * 0.5;
            const bcz = (box.minZ + box.maxZ) * 0.5;
            const origBoxDistSq =
              (escapeOrigin.x - bcx) * (escapeOrigin.x - bcx) + (escapeOrigin.z - bcz) * (escapeOrigin.z - bcz);
            const nextBoxDistSq = (x - bcx) * (x - bcx) + (z - bcz) * (z - bcz);
            if (nextBoxDistSq > origBoxDistSq + 0.0004) {
              continue;
            }
          }
        }

        return true;
      }
    }

    // Only block closed railway crossing gates at X = -40 and X = 40 (X = 0 is the tunnel-aligned elevated overpass bridge!)
    if (
      this.world.railway.isGateClosed &&
      Math.abs(x) < 50 &&
      Math.abs(x) > 8.5 &&
      (currentY === undefined || currentY < 2.2)
    ) {
      if (Math.abs(z - this.world.railway.railZ) < 3.6) {
        return true;
      }
    }

    return false;
  }

  private isBlockedByWoodenBridgeRail(
    x: number,
    z: number,
    radius: number,
    currentY?: number
  ): boolean {
    const activeColliders = this.getActiveColliders();
    for (let i = 0; i < activeColliders.length; i++) {
      const box = activeColliders[i];
      if (box.tag !== 'wooden_bridge_rail') continue;
      if (currentY !== undefined) {
        if (box.minY !== undefined && currentY + 1.85 <= box.minY + 0.08) continue;
        if (box.maxY !== undefined && currentY >= box.maxY - 0.12) continue;
      }
      if (
        x + radius > box.minX &&
        x - radius < box.maxX &&
        z + radius > box.minZ &&
        z - radius < box.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Smooth vehicle obstacle & tree-trunk sliding resolver:
   * - Round/narrow props (trees, rocks, pillars) deflect along their circular tangent so steering
   *   beside a tree lets the vehicle glide forward cleanly without ever needing to reverse.
   * - One-way interior wall escape: vehicles trapped inside a house/wall can drive cleanly outward.
   * - Walls/buildings allow X/Z axis sliding instead of locking movement.
   */
  private resolveVehicleWorldMove(
    currX: number,
    currZ: number,
    nextX: number,
    nextZ: number,
    radius: number,
    steerInput: number,
    currentY?: number
  ): { x: number; z: number; hit: boolean; slid: boolean } {
    const escapeOrigin = { x: currX, z: currZ };
    if (!this.checkCollision(nextX, nextZ, radius, escapeOrigin, currentY)) {
      return { x: nextX, z: nextZ, hit: false, slid: false };
    }

    const activeColliders = this.getActiveColliders();
    let rx = nextX;
    let rz = nextZ;
    let touchedRound = false;

    for (let i = 0; i < activeColliders.length; i++) {
      const box = activeColliders[i];
      if (currentY !== undefined) {
        if (box.minY !== undefined && currentY + 1.85 <= box.minY + 0.08) continue;
        if (box.maxY !== undefined && currentY >= box.maxY - 0.12) continue;
      }
      if (
        rx + radius <= box.minX ||
        rx - radius >= box.maxX ||
        rz + radius <= box.minZ ||
        rz - radius >= box.maxZ
      ) {
        continue;
      }

      const isRound = box.tag === 'tree' || box.tag === 'rock' || box.tag === 'station_pillar';
      if (isRound) {
        touchedRound = true;
        const cx = (box.minX + box.maxX) * 0.5;
        const cz = (box.minZ + box.maxZ) * 0.5;
        const halfExtent = Math.max(box.maxX - box.minX, box.maxZ - box.minZ) * 0.5;
        const minDist = halfExtent + radius + 0.04;
        let dx = rx - cx;
        let dz = rz - cz;
        let d = Math.hypot(dx, dz);

        if (d < 0.001) {
          // Dead center fallback: push perpendicular to travel direction biased by steering
          const stepDx = nextX - currX;
          const stepDz = nextZ - currZ;
          const sLen = Math.hypot(stepDx, stepDz) || 1;
          const sideSign = steerInput >= 0 ? 1 : -1;
          dx = (-stepDz / sLen) * sideSign;
          dz = (stepDx / sLen) * sideSign;
          d = 1;
        }

        if (d < minDist) {
          const nx = dx / d;
          const nz = dz / d;
          rx = cx + nx * minDist;
          rz = cz + nz * minDist;
        }
      }
    }

    if (touchedRound && !this.checkCollision(rx, rz, radius, escapeOrigin, currentY)) {
      return { x: rx, z: rz, hit: true, slid: true };
    }

    // Wall/building axis slide fallback: try sliding along X alone or Z alone
    const canSlideX = !this.checkCollision(nextX, currZ, radius, escapeOrigin, currentY);
    const canSlideZ = !this.checkCollision(currX, nextZ, radius, escapeOrigin, currentY);
    if (canSlideX && canSlideZ) {
      const dxAbs = Math.abs(nextX - currX);
      const dzAbs = Math.abs(nextZ - currZ);
      return dxAbs >= dzAbs
        ? { x: nextX, z: currZ, hit: true, slid: true }
        : { x: currX, z: nextZ, hit: true, slid: true };
    }
    if (canSlideX) {
      return { x: nextX, z: currZ, hit: true, slid: true };
    }
    if (canSlideZ) {
      return { x: currX, z: nextZ, hit: true, slid: true };
    }

    return { x: currX, z: currZ, hit: true, slid: false };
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
    this.effectiveAscend = Boolean(this.keys['Space'] || this.keys['KeyR']) || this.input.ascend;
    this.effectiveDescend =
      Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.keys['ControlLeft'] || this.keys['KeyQ']) ||
      this.input.descend;
  }

  private effectiveForward = 0;
  private effectiveRight = 0;
  private effectiveJump = false;
  private effectiveSprint = false;
  private effectiveBrake = false;
  private effectiveAscend = false;
  private effectiveDescend = false;

  private updatePlayer(dt: number) {
    if (this.sittingBench) {
      const wantsMove = Math.abs(this.effectiveForward) > 0.18 || Math.abs(this.effectiveRight) > 0.18 || this.effectiveJump;
      if (wantsMove) {
        this.standUpFromBench();
      } else {
        return;
      }
    }

    if (
      this.hudState.fishingState === 'waiting' ||
      this.hudState.fishingState === 'biting' ||
      this.hudState.fishingState === 'caught'
    ) {
      const allowWalkCancel = this.hudState.fishingState !== 'caught' || this.fishingCatchAnimTimer > 0.85;
      if (allowWalkCancel && (Math.abs(this.effectiveForward) > 0.2 || Math.abs(this.effectiveRight) > 0.2)) {
        this.cancelFishing();
      } else {
        return;
      }
    }

    const waterInfo =
      this.worldMode === 'personal_city'
        ? { inWater: false, waterSurfaceY: -10, depth: 0 }
        : getWaterSurfaceAndDepth(this.playerPos.x, this.playerPos.z);
    const inWaterNow = waterInfo.inWater && this.playerPos.y <= waterInfo.waterSurfaceY + 0.08;

    if (inWaterNow && !this.wasInWater) {
      soundSystem.playSplash();
    }
    this.wasInWater = inWaterNow;

    this.phaseToastCooldown = Math.max(0, this.phaseToastCooldown - dt);
    const boostMult = this.speedBoostTimer > 0 ? 1.25 : 1.0;
    const staminaMult = this.getStaminaSpeedMultiplier(false);
    const moveSpeed = (this.effectiveSprint ? 15.0 : 6.8) * boostMult * staminaMult * (inWaterNow ? 0.75 : 1.0);
    const hasMoveInput = Math.abs(this.effectiveForward) > 0.05 || Math.abs(this.effectiveRight) > 0.05;
    this.playerIsMovingNow = hasMoveInput;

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
      const prevX = this.playerPos.x;
      const prevZ = this.playerPos.z;

      const canStepX = !this.checkCollision(prevX + stepX, prevZ, 0.52, undefined, this.playerPos.y);
      if (canStepX) {
        this.playerPos.x += stepX;
      }
      const canStepZ = !this.checkCollision(this.playerPos.x, prevZ + stepZ, 0.52, undefined, this.playerPos.y);
      if (canStepZ) {
        this.playerPos.z += stepZ;
      }

      const wantDist = Math.hypot(stepX, stepZ);
      const actualMoveDist = Math.hypot(this.playerPos.x - prevX, this.playerPos.z - prevZ);
      this.playerMoveSpeedMs = actualMoveDist / Math.max(dt, 1e-3);
      const isBlockedOnFoot =
        (!canStepX && Math.abs(stepX) > 1e-4) ||
        (!canStepZ && Math.abs(stepZ) > 1e-4) ||
        actualMoveDist < wantDist * 0.25 ||
        this.checkCollision(prevX, prevZ, 0.5, undefined, this.playerPos.y);

      const hittingWoodBridgeRail = this.isBlockedByWoodenBridgeRail(
        prevX + stepX,
        prevZ + stepZ,
        0.52,
        this.playerPos.y
      );
      if (hittingWoodBridgeRail) {
        // Never phase through wooden bridge railings on foot — user must jump over them!
        this.playerBlockedTimer = 0;
      } else if (isBlockedOnFoot) {
        this.playerBlockedTimer += dt;
        if (this.playerBlockedTimer >= 1.25) {
          // Hold 1-2s continuously while trapped/blocked -> cleanly phase through the obstacle silently
          this.playerPos.x = prevX + stepX;
          this.playerPos.z = prevZ + stepZ;
        }
      } else if (!this.checkCollision(this.playerPos.x, this.playerPos.z, 0.52, undefined, this.playerPos.y)) {
        this.playerBlockedTimer = 0;
      }

      // Keep pedestrian safely inside Grand Suspension Bridge railings when walking across the deck
      if (
        this.playerPos.y > 2.0 &&
        this.playerPos.z >= 113 &&
        this.playerPos.z <= 362 &&
        Math.abs(this.playerPos.x) <= 7.8
      ) {
        this.playerPos.x = THREE.MathUtils.clamp(this.playerPos.x, -6.2, 6.2);
      }

      const movedDist = Math.hypot(stepX, stepZ);
      this.distanceWalked += movedDist;
      if (this.distanceWalked >= 1) {
        this.advanceMission('m_explore', this.distanceWalked);
        this.completeTutorialStep('move');
        this.distanceWalked = 0;
      }

      const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 12);

      if (this.isGrounded && !inWaterNow) {
        soundSystem.playFootstep(this.effectiveSprint);
      }
    } else {
      this.playerBlockedTimer = 0;
      this.playerMoveSpeedMs = 0;
    }

    const updatedGroundY = this.getActiveGroundHeight(this.playerPos.x, this.playerPos.z, this.playerPos.y);
    if (this.effectiveJump && this.isGrounded) {
      this.playerVelY = inWaterNow ? 7.4 : 8.2;
      this.isGrounded = false;
      soundSystem.playJump();
    }

    // Smooth step-up when walking up interior house stairs
    if (this.isGrounded && updatedGroundY > this.playerPos.y && updatedGroundY - this.playerPos.y <= 0.85) {
      this.playerPos.y = updatedGroundY;
      this.playerVelY = 0;
    } else {
      this.playerVelY -= (inWaterNow ? 15.0 : 21.0) * dt;
      this.playerPos.y += this.playerVelY * dt;

      if (this.playerPos.y <= updatedGroundY) {
        this.playerPos.y = updatedGroundY;
        this.playerVelY = 0;
        this.isGrounded = true;
      }
    }

    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
  }

  private updateActiveVehicle(dt: number) {
    const v = this.activeVehicle;
    if (!v) return;

    this.phaseToastCooldown = Math.max(0, this.phaseToastCooldown - dt);
    const throttle = this.effectiveForward;
    const steerInput = -this.effectiveRight;
    const isBicycle = v.type === 'bicycle';
    const isSkateboard = v.type === 'skateboard';

    // -----------------------------------------------------------------------
    // DEDICATED 3D HELICOPTER FLIGHT PHYSICS (Free-Roam Anywhere Over Infinite Map)
    // -----------------------------------------------------------------------
    if (v.type === 'helicopter') {
      const hasFuel = v.fuel > 0;
      const liftDir = (this.effectiveAscend ? 1 : 0) - (this.effectiveDescend ? 1 : 0);

      // Spool main & tail rotors smoothly
      const targetRpm = hasFuel ? 1.0 : 0.08;
      v.rotorRpm = THREE.MathUtils.damp(v.rotorRpm ?? 0, targetRpm, 2.6, dt);
      if (v.mainRotorPivot) {
        v.mainRotorPivot.rotation.y += (5 + v.rotorRpm * 24) * dt;
      }
      if (v.tailRotorPivot) {
        v.tailRotorPivot.rotation.x += (12 + v.rotorRpm * 36) * dt;
      }
      if (v.rotorBlurDisc) {
        const blurOp = THREE.MathUtils.clamp((v.rotorRpm - 0.45) * 1.4, 0, 0.72);
        v.rotorBlurDisc.visible = blurOp > 0.02;
        (v.rotorBlurDisc.material as THREE.MeshBasicMaterial).opacity = blurOp;
        v.rotorBlurDisc.rotation.z -= v.rotorRpm * 14 * dt;
      }

      const rawGroundY = this.getActiveGroundHeight(v.group.position.x, v.group.position.z, v.group.position.y);
      const waterAtPos =
        this.worldMode === 'personal_city'
          ? { inWater: false, waterSurfaceY: -10, depth: 0 }
          : getWaterSurfaceAndDepth(v.group.position.x, v.group.position.z);
      const minFloorY = waterAtPos.inWater ? Math.max(rawGroundY, waterAtPos.waterSurfaceY + 0.18) : rawGroundY;

      // Vertical collective thrust & gentle hover stabilization
      const canFly = hasFuel && v.rotorRpm > 0.55;
      const targetVertVel = !canFly
        ? v.group.position.y > minFloorY + 0.1
          ? -7.5
          : 0
        : liftDir > 0
        ? 14.5
        : liftDir < 0
        ? -12.5
        : 0;
      v.verticalSpeed = THREE.MathUtils.damp(v.verticalSpeed ?? 0, targetVertVel, 5.2, dt);

      const nextY = THREE.MathUtils.clamp(v.group.position.y + v.verticalSpeed * dt, minFloorY, 165);
      v.group.position.y = nextY;
      const altitudeAboveGround = Math.max(0, nextY - minFloorY);
      const isAirborne = altitudeAboveGround > 0.45;

      // Fuel consumption (gentle so players can tour cities freely)
      if (hasFuel && (isAirborne || Math.abs(throttle) > 0.1 || liftDir > 0)) {
        v.fuel = Math.max(0, v.fuel - dt * (0.22 + Math.abs(throttle) * 0.14 + (liftDir > 0 ? 0.1 : 0)));
      }

      // Yaw rotation & cyclic bank/pitch attitude
      v.steering = THREE.MathUtils.damp(v.steering, steerInput, 7.5, dt);
      const yawRate = isAirborne ? v.handling * 0.82 : 0.72;
      v.group.rotation.y += v.steering * yawRate * dt;

      // Forward / reverse flight airspeed (boosted by stamina Prima / Turbo Elixir)
      const heliBoost = this.getStaminaSpeedMultiplier(true);
      const heliMax = v.maxSpeed * heliBoost;
      const targetAirSpeed = canFly && isAirborne
        ? throttle > 0
          ? throttle * heliMax
          : throttle * 16
        : 0;
      const dragRate = Math.abs(throttle) > 0.08 ? 2.4 : 1.7;
      v.speed = THREE.MathUtils.damp(v.speed, targetAirSpeed, dragRate, dt);

      const heading = v.group.rotation.y;
      const dx = Math.sin(heading) * v.speed * dt;
      const dz = Math.cos(heading) * v.speed * dt;

      if (altitudeAboveGround < 1.6) {
        // Low-altitude ground clearance check
        const nextX = v.group.position.x + dx;
        const nextZ = v.group.position.z + dz;
        if (!this.checkCollision(nextX, nextZ, v.halfWidth * 0.85, undefined, nextY)) {
          v.group.position.x = nextX;
          v.group.position.z = nextZ;
        } else {
          v.speed *= 0.4;
        }
      } else {
        // High-altitude unobstructed 3D flight across skyscrapers, lakes & mountains!
        v.group.position.x += dx;
        v.group.position.z += dz;
      }

      // Dynamic helicopter fuselage pitch (nose dips when accelerating forward) + bank roll + subtle hover bob
      const speedRatio = v.speed / Math.max(1, v.maxSpeed);
      const targetPitch = isAirborne ? THREE.MathUtils.clamp(speedRatio * 0.24 + throttle * 0.06, -0.22, 0.26) : 0;
      const targetRoll = isAirborne ? THREE.MathUtils.clamp(-v.steering * (0.18 + Math.abs(speedRatio) * 0.14), -0.32, 0.32) : 0;
      v.bodyGroup.rotation.x = THREE.MathUtils.damp(v.bodyGroup.rotation.x, targetPitch, 5.2, dt);
      v.bodyGroup.rotation.z = THREE.MathUtils.damp(v.bodyGroup.rotation.z, targetRoll, 5.5, dt);
      v.bodyGroup.position.y = isAirborne ? Math.sin(this.elapsedTime * 3.1) * 0.06 : 0;

      // Show user's own customized pilot rig through cockpit glass in 3rd-person, hide in POV/hood
      v.driverDummy.visible = false;
      this.playerRig.root.visible = !this.hideCharacter && this.cameraMode !== 'hood';

      // Auto-follow chase camera smoothly behind flying helicopter
      if (!this.hideCharacter && Math.abs(v.speed) > 2.5) {
        let diff = heading - this.camYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.camYaw += diff * Math.min(1, dt * 2.4);
      }

      // Sync lights, audio, player coordinates & HUD
      const thrustNorm = Math.min(1, Math.abs(speedRatio) * 0.7 + (liftDir > 0 ? 0.55 : 0));
      soundSystem.updateHelicopterRotor(v.rotorRpm, thrustNorm);
      this.updateVehicleLighting(v, Boolean(this.lastIsNight), false, true, 0, false, false);

      this.playerPos.copy(v.group.position);
      this.playerYaw = heading;
      this.hudState.speedKmh = Math.round(Math.hypot(v.speed, v.verticalSpeed) * 3.6);
      this.hudState.altitude = Math.round(altitudeAboveGround);
      this.hudState.fuel = Math.round(v.fuel);

      const movedDist = Math.hypot(dx, dz);
      if (movedDist > 0.02) {
        this.distanceWalked += movedDist;
        if (this.distanceWalked >= 2) {
          this.advanceMission('m_explore', this.distanceWalked);
          this.distanceWalked = 0;
        }
      }
      return;
    }

    if (isBicycle || isSkateboard) {
      v.fuel = 100;
    } else if (Math.abs(throttle) > 0.1 && v.fuel > 0) {
      v.fuel = Math.max(0, v.fuel - dt * 0.45);
    }

    const waterInfo =
      this.worldMode === 'personal_city'
        ? { inWater: false, waterSurfaceY: -10, depth: 0 }
        : getWaterSurfaceAndDepth(v.group.position.x, v.group.position.z);
    const isWaterVehicle = v.type === 'jetski' || v.type === 'boat';
    const isSubmerged = !isWaterVehicle && waterInfo.inWater && v.group.position.y < waterInfo.waterSurfaceY + 0.45;

    // If actively fishing from a Fishing Boat, hold steady until the player accelerates away
    if (v.type === 'boat' && (this.hudState.fishingState === 'waiting' || this.hudState.fishingState === 'biting')) {
      if (Math.abs(throttle) > 0.25) {
        this.cancelFishing();
      } else {
        v.speed = THREE.MathUtils.damp(v.speed, 0, 5.0, dt);
        const waterBob = Math.sin(this.elapsedTime * 3.8) * 0.05;
        const surfY = waterInfo.inWater ? waterInfo.waterSurfaceY : WATER_SURFACE_Y;
        v.group.position.y = THREE.MathUtils.damp(v.group.position.y, surfY + waterBob, 10, dt);
        this.playerPos.copy(v.group.position);
        this.playerYaw = v.group.rotation.y;
        soundSystem.updateEngine(0, false);
        return;
      }
    }

    if (isSubmerged && !this.vehicleWasInWater) {
      soundSystem.playSplash();
    }
    this.vehicleWasInWater = isSubmerged;

    const canAccelerate = isBicycle || isSkateboard || v.fuel > 0;
    const vehicleStaminaMult = this.getStaminaSpeedMultiplier(true);
    const effectiveMaxSpeed = (isSubmerged ? v.maxSpeed * 0.62 : v.maxSpeed) * vehicleStaminaMult;
    const turboAccelMult = this.turboBoostTimer > 0 ? 1.35 : 1.0;
    if (this.effectiveBrake) {
      v.speed = THREE.MathUtils.damp(v.speed, 0, 5.5, dt);
    } else if (Math.abs(throttle) > 0.05 && canAccelerate) {
      const targetMax = throttle > 0 ? effectiveMaxSpeed : -effectiveMaxSpeed * 0.45;
      v.speed = THREE.MathUtils.damp(v.speed, targetMax * Math.abs(throttle), v.acceleration * 0.08 * turboAccelMult, dt);
    } else {
      v.speed = THREE.MathUtils.damp(v.speed, 0, 1.8, dt);
    }

    v.steering = THREE.MathUtils.damp(v.steering, steerInput * 0.55, 8, dt);
    v.frontWheelPivots.forEach((p) => {
      p.rotation.y = v.steering;
    });

    const brakingNow = this.effectiveBrake || (throttle < -0.1 && v.speed > 1);
    const stoppedNow = Math.abs(v.speed) < 0.45;
    const isNightNow = this.hudState.timeOfDay < 6.2 || this.hudState.timeOfDay > 18.2;
    const blinkOn = Math.floor(this.elapsedTime * 3.4) % 2 === 0;
    const playerTurnDir: -1 | 0 | 1 =
      steerInput > 0.14 || v.steering > 0.12
        ? 1
        : steerInput < -0.14 || v.steering < -0.12
          ? -1
          : 0;
    this.updateVehicleLighting(v, isNightNow, brakingNow, stoppedNow, playerTurnDir, blinkOn, false);

    // Allow steering to pivot smoothly even at low speed (and let boats pivot effortlessly inside narrow city rivers)
    const turnAuthority =
      Math.abs(v.speed) > 0.25
        ? Math.min(1, Math.abs(v.speed) / (isWaterVehicle ? 3.5 : 5.5))
        : Math.abs(throttle) > 0.1
          ? isWaterVehicle
            ? 0.85
            : 0.62
          : isWaterVehicle && Math.abs(steerInput) > 0.12
            ? 0.72
            : 0;
    if (turnAuthority > 0) {
      const dirSign =
        Math.abs(v.speed) > 0.25
          ? v.speed >= 0
            ? 1
            : -1
          : Math.abs(throttle) > 0.1
            ? throttle >= 0
              ? 1
              : -1
            : 1;
      const boatTurnBoost = v.type === 'boat' && Math.abs(v.speed) < 8 ? 1.28 : 1.0;
      const deltaHeading = v.steering * v.handling * boatTurnBoost * dirSign * dt * turnAuthority;
      v.group.rotation.y += deltaHeading;
      if (this.hideCharacter) {
        this.camYaw += deltaHeading;
      }
    }

    const heading = v.group.rotation.y;
    const vx = Math.sin(heading) * v.speed * dt;
    const vz = Math.cos(heading) * v.speed * dt;
    const currX = v.group.position.x;
    const currZ = v.group.position.z;
    const rawNextX = currX + vx;
    const rawNextZ = currZ + vz;

    let finalX = rawNextX;
    let finalZ = rawNextZ;
    let blocked = false;
    let slidObstacle = false;

    const vehY = isWaterVehicle ? (waterInfo.inWater ? waterInfo.waterSurfaceY : WATER_SURFACE_Y) : v.group.position.y;
    if (isWaterVehicle) {
      // JetSkis & Fishing Boats glide freely across Danau Raya, Sungai Lintas Kota, Danau Biru & under boat-clearance bridges!
      const nextInWater = getWaterSurfaceAndDepth(rawNextX, rawNextZ).inWater;
      if (nextInWater) {
        const res = this.resolveVehicleWorldMove(currX, currZ, rawNextX, rawNextZ, v.halfWidth, steerInput, vehY);
        finalX = res.x;
        finalZ = res.z;
        slidObstacle = res.slid;
        blocked = res.hit && !res.slid;
      } else {
        const slideX = getWaterSurfaceAndDepth(rawNextX, currZ).inWater && !this.checkCollision(rawNextX, currZ, v.halfWidth, undefined, vehY);
        const slideZ = getWaterSurfaceAndDepth(currX, rawNextZ).inWater && !this.checkCollision(currX, rawNextZ, v.halfWidth, undefined, vehY);
        if (slideX) {
          finalX = rawNextX;
          finalZ = currZ;
          slidObstacle = true;
        } else if (slideZ) {
          finalX = currX;
          finalZ = rawNextZ;
          slidObstacle = true;
        } else {
          blocked = true;
        }
      }
    } else {
      // User can drive freely across terrain, wade through water, AND smoothly slide past trees/obstacles!
      const res = this.resolveVehicleWorldMove(currX, currZ, rawNextX, rawNextZ, v.halfWidth, steerInput, vehY);
      finalX = res.x;
      finalZ = res.z;
      slidObstacle = res.slid;
      blocked = res.hit && !res.slid;

      // Guardrail clamp while driving atop the 260m Grand Suspension Bridge deck
      if (v.group.position.y > 2.0 && finalZ >= 108 && finalZ <= 362 && Math.abs(currX) <= 7.8) {
        finalX = THREE.MathUtils.clamp(finalX, -5.75, 5.75);
      }
    }

    // Prevent user's vehicle from overlapping ANY other vehicle (parked or NPC)
    const overlapsOtherVehicle = (tx: number, tz: number): boolean => {
      for (const other of this.vehicles) {
        if (other === v || !this.isVehicleInActiveWorld(other)) continue;
        if (
          this.vehiclesWouldOverlap(
            tx,
            tz,
            heading,
            v,
            other.group.position.x,
            other.group.position.z,
            other.group.rotation.y,
            other,
            0.2
          )
        ) {
          const npcMatch = this.npcCars.find((c) => c.vehicle === other);
          if (npcMatch) npcMatch.resumeCooldown = Math.max(npcMatch.resumeCooldown, 1.5);
          return true;
        }
      }
      if (this.worldMode !== 'adventure_city') return false;
      for (const nc of this.npcCars) {
        if (nc.vehicle === v || !nc.vehicle.group.visible || nc.vehicle.hasNpcRider) continue;
        if (
          this.vehiclesWouldOverlap(
            tx,
            tz,
            heading,
            v,
            nc.vehicle.group.position.x,
            nc.vehicle.group.position.z,
            nc.vehicle.group.rotation.y,
            nc.vehicle,
            0.2
          )
        ) {
          nc.resumeCooldown = Math.max(nc.resumeCooldown, 1.5);
          return true;
        }
      }
      return false;
    };

    if (!blocked && overlapsOtherVehicle(finalX, finalZ)) {
      if (!overlapsOtherVehicle(finalX, currZ) && !this.checkCollision(finalX, currZ, v.halfWidth, undefined, vehY)) {
        finalZ = currZ;
        slidObstacle = true;
      } else if (!overlapsOtherVehicle(currX, finalZ) && !this.checkCollision(currX, finalZ, v.halfWidth, undefined, vehY)) {
        finalX = currX;
        slidObstacle = true;
      } else {
        blocked = true;
      }
    }

    const holdingDrive = Math.abs(throttle) > 0.2 && canAccelerate && !this.effectiveBrake;
    const intendedDist = Math.hypot(vx, vz);
    const moveStepX = finalX - currX;
    const moveStepZ = finalZ - currZ;
    const actualDist = blocked ? 0 : Math.hypot(moveStepX, moveStepZ);
    const driveSign = Math.abs(v.speed) > 0.1 ? Math.sign(v.speed) : Math.sign(throttle);
    const forwardProgress =
      (moveStepX * Math.sin(heading) + moveStepZ * Math.cos(heading)) * driveSign;
    const stuckMinStep = isSkateboard ? dt * 1.35 : dt * 0.6;
    const isVehStuck =
      blocked ||
      (slidObstacle && forwardProgress < Math.max(intendedDist * 0.45, stuckMinStep)) ||
      (holdingDrive && actualDist < stuckMinStep) ||
      this.checkCollision(currX, currZ, v.halfWidth, undefined, vehY) ||
      overlapsOtherVehicle(currX, currZ) ||
      (isSkateboard && overlapsOtherVehicle(rawNextX, rawNextZ));

    const phaseHoldThreshold = isSkateboard ? 0.55 : 1.25;
    const vehHittingWoodBridgeRail = this.isBlockedByWoodenBridgeRail(rawNextX, rawNextZ, v.halfWidth, vehY);
    let phasingNow = false;
    if (
      !vehHittingWoodBridgeRail &&
      holdingDrive &&
      (isVehStuck ||
        (this.vehicleBlockedTimer >= phaseHoldThreshold &&
          this.checkCollision(rawNextX, rawNextZ, v.halfWidth, undefined, vehY)))
    ) {
      this.vehicleBlockedTimer += dt;
      if (this.vehicleBlockedTimer >= phaseHoldThreshold) {
        // Hold Gas/Reverse continuously while wedged/trapped -> phase cleanly through obstacle or vehicle
        phasingNow = true;
        blocked = false;
        slidObstacle = false;
        const phaseMax = isSkateboard ? 11.5 : 13.5;
        const phaseTarget = Math.sign(throttle) * Math.min(effectiveMaxSpeed, phaseMax);
        v.speed = THREE.MathUtils.damp(v.speed, phaseTarget, isSkateboard ? 11 : 8, dt);
        finalX = currX + Math.sin(heading) * v.speed * dt;
        finalZ = currZ + Math.cos(heading) * v.speed * dt;
      }
    } else if (!holdingDrive || vehHittingWoodBridgeRail) {
      this.vehicleBlockedTimer = 0;
    } else if (!isVehStuck && !overlapsOtherVehicle(finalX, finalZ)) {
      this.vehicleBlockedTimer = 0;
    }

    if (!blocked) {
      v.group.position.x = finalX;
      v.group.position.z = finalZ;
      if (slidObstacle && !phasingNow) {
        const intended = Math.hypot(vx, vz) || 0.001;
        const actual = Math.hypot(finalX - currX, finalZ - currZ);
        // Keep moving smoothly along the tree/wall tangent with gentle friction instead of bouncing backward
        const keepRatio = THREE.MathUtils.clamp(actual / intended, 0.45, 0.96);
        v.speed *= keepRatio;
        if (Math.abs(steerInput) > 0.08 && Math.abs(throttle) > 0.1) {
          v.group.rotation.y += steerInput * v.handling * 0.45 * dt;
        }
      }
    } else {
      if (Math.abs(v.speed) > 7) {
        v.health = Math.max(15, v.health - Math.abs(v.speed) * 0.55);
        v.speed = -v.speed * 0.22;
      } else {
        // At low speed head-on contact, halt cleanly without trapping player in reverse-bounce loop
        v.speed = 0;
      }
    }

    let groundY = this.getActiveGroundHeight(v.group.position.x, v.group.position.z, v.group.position.y);
    if (isWaterVehicle) {
      const nextWaterInfo =
        this.worldMode === 'personal_city'
          ? { inWater: false, waterSurfaceY: WATER_SURFACE_Y, depth: 0 }
          : getWaterSurfaceAndDepth(v.group.position.x, v.group.position.z);
      const surfY = nextWaterInfo.inWater ? nextWaterInfo.waterSurfaceY : WATER_SURFACE_Y;
      const waterBob = Math.sin(this.elapsedTime * 4.5) * 0.055 + Math.min(0.08, Math.abs(v.speed) * 0.003);
      groundY = surfY + waterBob;
    } else if (isSubmerged && this.worldMode === 'adventure_city') {
      groundY += Math.sin(this.elapsedTime * 3.8) * 0.02;
    }
    let olliePitch = 0;
    if (isSkateboard) {
      if (this.effectiveJump && this.skateOllieOffset <= 0.005) {
        this.skateOllieVel = 5.4;
        soundSystem.playJump();
      }
      if (this.skateOllieOffset > 0 || this.skateOllieVel > 0) {
        this.skateOllieOffset += this.skateOllieVel * dt;
        this.skateOllieVel -= 18.0 * dt;
        if (this.skateOllieOffset <= 0) {
          this.skateOllieOffset = 0;
          this.skateOllieVel = 0;
        }
      }
      olliePitch = this.skateOllieOffset > 0.01 ? THREE.MathUtils.clamp(-this.skateOllieVel * 0.055, -0.32, 0.22) : 0;
    }

    let slopePitch = 0;
    let slopeRoll = 0;
    if (!isWaterVehicle) {
      const align = this.computeRoadSlopeAlignment(
        v.group.position.x,
        v.group.position.z,
        v.group.position.y,
        heading,
        v.halfLength,
        v.halfWidth
      );
      groundY = isSubmerged && this.worldMode === 'adventure_city'
        ? align.supportY + Math.sin(this.elapsedTime * 3.8) * 0.02
        : align.supportY;
      slopePitch = align.pitch;
      slopeRoll = align.roll;
    }

    const dampedVehY = THREE.MathUtils.damp(
      v.group.position.y,
      groundY,
      groundY > v.group.position.y ? 28 : 14,
      dt
    );
    const snappedVehY =
      !isWaterVehicle && groundY > dampedVehY && groundY - dampedVehY < 1.25
        ? groundY
        : dampedVehY;
    v.group.position.y = snappedVehY + (isSkateboard ? this.skateOllieOffset : 0);

    // Align the entire vehicle root (chassis + wheels + rider) parallel with the road slope
    v.group.rotation.x = THREE.MathUtils.damp(v.group.rotation.x, slopePitch, 16, dt);
    v.group.rotation.z = THREE.MathUtils.damp(v.group.rotation.z, slopeRoll, 14, dt);

    const leanMult =
      v.type === 'motorbike' ||
      v.type === 'cub' ||
      v.type === 'street_naked' ||
      v.type === 'motorsport' ||
      v.type === 'scooter' ||
      isBicycle ||
      isSkateboard
        ? 0.28
        : 0.065;
    // Keep bodyGroup strictly for dynamic suspension squat/dive & cornering body roll on top of road alignment
    const targetBodyPitch = -throttle * 0.03 + olliePitch;
    const targetBodyRoll = -steerInput * (v.speed / v.maxSpeed) * leanMult;
    v.bodyGroup.rotation.x = THREE.MathUtils.damp(v.bodyGroup.rotation.x, targetBodyPitch, 8, dt);
    v.bodyGroup.rotation.z = THREE.MathUtils.damp(v.bodyGroup.rotation.z, targetBodyRoll, 8, dt);

    const wheelSpin = v.speed * dt * (isSkateboard ? 7.5 : 2.2);
    v.wheels.forEach((w) => {
      w.rotation.x += wheelSpin;
    });

    if (isBicycle) {
      this.walkAnimTime += v.speed * dt * 1.45;
      const pedalSwing = Math.sin(this.walkAnimTime) * (Math.abs(v.speed) > 0.2 ? 0.36 : 0);
      this.playerRig.leftLegPivot.rotation.x = -0.72 + pedalSwing;
      this.playerRig.rightLegPivot.rotation.x = -0.72 - pedalSwing;
      this.playerRig.leftKneePivot.rotation.x = 0.82 - pedalSwing * 0.85;
      this.playerRig.rightKneePivot.rotation.x = 0.82 + pedalSwing * 0.85;
    } else if (isSkateboard) {
      if (this.skateOllieOffset <= 0.02 && throttle > 0.12 && v.speed < effectiveMaxSpeed * 0.82) {
        // Rhythmic street kick-push animation on rear leg while accelerating
        this.walkAnimTime += dt * 7.2;
        const kick = Math.sin(this.walkAnimTime);
        this.playerRig.rightLegPivot.rotation.set(kick * 0.52, 0, 0.14);
        this.playerRig.rightKneePivot.rotation.set(Math.max(0.1, -kick * 0.65), 0, 0);
        this.playerRig.leftLegPivot.rotation.set(-0.22, 0, -0.14);
        this.playerRig.leftKneePivot.rotation.set(0.38, 0, 0);
      } else {
        // Athletic balanced cruising / ollie stance
        const airTuck = this.skateOllieOffset > 0.05 ? 0.45 : 0;
        this.playerRig.leftLegPivot.rotation.set(-0.22 - airTuck, 0, -0.18);
        this.playerRig.rightLegPivot.rotation.set(-0.22 - airTuck, 0, 0.18);
        this.playerRig.leftKneePivot.rotation.set(0.38 + airTuck * 1.1, 0, 0);
        this.playerRig.rightKneePivot.rotation.set(0.38 + airTuck * 1.1, 0, 0);
      }
      this.playerRig.leftArmPivot.rotation.set(-0.14, 0, -0.58 - steerInput * 0.18);
      this.playerRig.rightArmPivot.rotation.set(-0.14, 0, 0.58 - steerInput * 0.18);
    }

    this.playerPos.copy(v.group.position);
    this.playerYaw = v.group.rotation.y;

    if (!this.hideCharacter && Math.abs(v.speed) > 2.0) {
      let angleDiff = v.group.rotation.y - this.camYaw;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      this.camYaw += angleDiff * dt * 2.4;
    }

    if (!isBicycle && !isSkateboard) {
      soundSystem.updateEngine(v.speed / v.maxSpeed, brakingNow);
    }
  }

  /**
   * Computes exact ground pitch, cross-slope roll, and wheel-chord support height so any ground
   * vehicle (short bike to long bus/truck) stays flush and parallel with uphill/downhill roads.
   */
  private computeRoadSlopeAlignment(
    x: number,
    z: number,
    refY: number,
    heading: number,
    halfLength: number,
    halfWidth: number
  ): { pitch: number; roll: number; supportY: number } {
    const fwdX = Math.sin(heading);
    const fwdZ = Math.cos(heading);
    const leftX = Math.cos(heading);
    const leftZ = -Math.sin(heading);
    const sampleL = THREE.MathUtils.clamp(halfLength * 0.78, 0.55, 3.8);
    const sampleW = THREE.MathUtils.clamp(halfWidth * 0.75, 0.35, 1.15);

    const centerY = this.getActiveGroundHeight(x, z, refY);
    let aheadY = this.getActiveGroundHeight(x + fwdX * sampleL, z + fwdZ * sampleL, centerY);
    let behindY = this.getActiveGroundHeight(x - fwdX * sampleL, z - fwdZ * sampleL, centerY);
    let leftY = this.getActiveGroundHeight(x + leftX * sampleW, z + leftZ * sampleW, centerY);
    let rightY = this.getActiveGroundHeight(x - leftX * sampleW, z - leftZ * sampleW, centerY);

    // Reject sheer drop-offs / vertical wall spikes outside normal driveable road gradients
    const maxStepL = sampleL * 1.45;
    if (Math.abs(aheadY - centerY) > maxStepL) aheadY = centerY;
    if (Math.abs(behindY - centerY) > maxStepL) behindY = centerY;
    const maxStepW = sampleW * 0.95;
    if (Math.abs(leftY - centerY) > maxStepW) leftY = centerY;
    if (Math.abs(rightY - centerY) > maxStepW) rightY = centerY;

    const pitch = THREE.MathUtils.clamp(-Math.atan2(aheadY - behindY, sampleL * 2), -0.68, 0.68);
    const roll = THREE.MathUtils.clamp(Math.atan2(leftY - rightY, sampleW * 2), -0.28, 0.28);
    const chordMidY = (aheadY + behindY) * 0.5;
    const supportY = Math.max(centerY, Math.min(centerY + 0.32, chordMidY));
    return { pitch, roll, supportY };
  }

  private updateCamera(dt: number) {
    const isNightNow = this.hudState.timeOfDay >= 18.0 || this.hudState.timeOfDay < 6.0;

    if (this.hudState.activeModal === 'character') {
      this.restoreHiddenCockpitTargets();
      this.cockpitSystem?.hide();
      const isNarrow = window.innerWidth < 768;
      const dist = isNarrow ? 3.25 : 2.95;
      // Offset look target slightly lower on mobile (drawer at bottom) or right on desktop (drawer on right)
      const targetY = this.playerPos.y + (isNarrow ? 0.58 : 1.08);
      const charPitch = Math.max(0.05, this.camPitch);
      const horizDist = dist * Math.cos(charPitch);
      const vertDist = dist * Math.sin(charPitch);
      _camOffset.set(-Math.sin(this.camYaw) * horizDist, vertDist, -Math.cos(this.camYaw) * horizDist);

      if (!isNarrow) {
        // Shift target along camera-right so character sits cleanly in the left viewport half
        const rightX = Math.cos(this.camYaw) * 0.65;
        const rightZ = -Math.sin(this.camYaw) * 0.65;
        _camTarget.set(this.playerPos.x + rightX, targetY, this.playerPos.z + rightZ);
      } else {
        _camTarget.set(this.playerPos.x, targetY, this.playerPos.z);
      }

      _desiredCamPos.copy(_camTarget).add(_camOffset);
      const minY = this.getActiveGroundHeight(_desiredCamPos.x, _desiredCamPos.z) + 0.55;
      _desiredCamPos.y = Math.max(minY, _desiredCamPos.y);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _desiredCamPos.x, 14, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _desiredCamPos.y, 14, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _desiredCamPos.z, 14, dt);
      this.camera.lookAt(_camTarget);
      return;
    }

    if (this.inTrain) {
      this.restoreHiddenCockpitTargets();
      this.cockpitSystem?.hide();
      const rw = this.world.railway;
      const w1 = rw.train.wagons[0];
      const trainTarget = w1.position;
      // Show user's own customized character in external view, hide in POV/Hood interior camera
      const insideTrain = this.hideCharacter || this.cameraMode === 'hood';
      rw.train.passengerDummy.visible = false;
      this.playerRig.root.visible = !insideTrain;
      if (this.hideCharacter) {
        const yaw = w1.rotation.y;
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        const camLx = 0.45;
        const camLz = 0.85;
        const eyeX = trainTarget.x + camLx * cosY + camLz * sinY;
        const eyeY = trainTarget.y + 2.52;
        const eyeZ = trainTarget.z - camLx * sinY + camLz * cosY;
        const fpPitch = THREE.MathUtils.clamp(this.camPitch, -0.58, 0.72);
        const cp = Math.cos(fpPitch);
        this.camera.position.set(eyeX, eyeY, eyeZ);
        _camTarget.set(
          eyeX + Math.sin(this.camYaw) * cp * 22,
          eyeY - Math.sin(fpPitch) * 22,
          eyeZ + Math.cos(this.camYaw) * cp * 22
        );
        this.camera.lookAt(_camTarget);
        return;
      }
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
          trainTarget.y + 2.55,
          trainTarget.z - camLx * sinY + camLz * cosY
        );
        _camTarget.set(
          trainTarget.x + lookLx * cosY + lookLz * sinY,
          trainTarget.y + 2.35,
          trainTarget.z - lookLx * sinY + lookLz * cosY
        );
        this.camera.lookAt(_camTarget);
        return;
      }
      const dist = this.cameraMode === 'far_chase' ? 21 : 14.5;
      _camTarget.set(trainTarget.x, trainTarget.y + 2.35, trainTarget.z);
      const horizDist = dist * Math.cos(this.camPitch);
      const vertDist = dist * Math.sin(this.camPitch);
      _camOffset.set(-Math.sin(this.camYaw) * horizDist, vertDist, -Math.cos(this.camYaw) * horizDist);
      const rawTrainCamY = _camTarget.y + _camOffset.y;
      const minTrainCamY = trainTarget.y + 1.1;
      if (rawTrainCamY < minTrainCamY) {
        _camTarget.y += (minTrainCamY - rawTrainCamY) * 1.15;
      }
      this.camera.position.set(
        _camTarget.x + _camOffset.x,
        Math.max(minTrainCamY, rawTrainCamY),
        _camTarget.z + _camOffset.z
      );
      this.camera.lookAt(_camTarget);
      return;
    }

    if (this.inExpressTrain) {
      this.restoreHiddenCockpitTargets();
      this.cockpitSystem?.hide();
      const exRw = this.world.expressRailway;
      const w1 = exRw.train.wagons[0];
      const trainTarget = w1.position;
      const insideTrain = this.hideCharacter || this.cameraMode === 'hood';
      exRw.train.passengerDummy.visible = false;
      this.playerRig.root.visible = !insideTrain;
      if (this.hideCharacter) {
        const yaw = w1.rotation.y;
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        const camLx = 0.45;
        const camLz = 0.85;
        const eyeX = trainTarget.x + camLx * cosY + camLz * sinY;
        const eyeY = trainTarget.y + 2.52;
        const eyeZ = trainTarget.z - camLx * sinY + camLz * cosY;
        const fpPitch = THREE.MathUtils.clamp(this.camPitch, -0.58, 0.72);
        const cp = Math.cos(fpPitch);
        this.camera.position.set(eyeX, eyeY, eyeZ);
        _camTarget.set(
          eyeX + Math.sin(this.camYaw) * cp * 22,
          eyeY - Math.sin(fpPitch) * 22,
          eyeZ + Math.cos(this.camYaw) * cp * 22
        );
        this.camera.lookAt(_camTarget);
        return;
      }
      if (this.cameraMode === 'hood') {
        const yaw = w1.rotation.y;
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        const camLx = 0.5;
        const camLz = 0.88;
        const lookLx = 22;
        const lookLz = 3.8;
        this.camera.position.set(
          trainTarget.x + camLx * cosY + camLz * sinY,
          trainTarget.y + 2.55,
          trainTarget.z - camLx * sinY + camLz * cosY
        );
        _camTarget.set(
          trainTarget.x + lookLx * cosY + lookLz * sinY,
          trainTarget.y + 2.35,
          trainTarget.z - lookLx * sinY + lookLz * cosY
        );
        this.camera.lookAt(_camTarget);
        return;
      }
      const inSubwayBore = trainTarget.y < -1.5;
      const dist = inSubwayBore ? 8.6 : this.cameraMode === 'far_chase' ? 21 : 14.5;
      _camTarget.set(trainTarget.x, trainTarget.y + (inSubwayBore ? 2.0 : 2.35), trainTarget.z);
      const effectivePitch = inSubwayBore ? THREE.MathUtils.clamp(this.camPitch, -0.08, 0.22) : this.camPitch;
      const horizDist = dist * Math.cos(effectivePitch);
      const vertDist = dist * Math.sin(effectivePitch);
      _camOffset.set(-Math.sin(this.camYaw) * horizDist, vertDist, -Math.cos(this.camYaw) * horizDist);
      let rawTrainCamY = _camTarget.y + _camOffset.y;
      const minTrainCamY = trainTarget.y + 1.25;
      if (inSubwayBore) {
        rawTrainCamY = THREE.MathUtils.clamp(rawTrainCamY, minTrainCamY, trainTarget.y + 3.45);
      } else if (rawTrainCamY < minTrainCamY) {
        _camTarget.y += (minTrainCamY - rawTrainCamY) * 1.15;
      }
      this.camera.position.set(
        _camTarget.x + _camOffset.x,
        Math.max(minTrainCamY, rawTrainCamY),
        _camTarget.z + _camOffset.z
      );
      this.camera.lookAt(_camTarget);
      return;
    }

    if (this.inCableCar) {
      this.restoreHiddenCockpitTargets();
      this.cockpitSystem?.hide();
      const cc = this.world.cableCar;
      const activeTrain = cc.trains[cc.activeTrainIdx];
      const leadCar = activeTrain.cars[0];
      const cPos = leadCar.position;
      // Show user's own customized character inside suspended monorail in external view, hide in POV/Hood
      const insideCable = this.hideCharacter || this.cameraMode === 'hood';
      activeTrain.passengerDummy.visible = false;
      this.playerRig.root.visible = !insideCable;
      if (this.hideCharacter) {
        const yaw = leadCar.rotation.y;
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);
        const eyeX = cPos.x + fx * 1.45;
        const eyeY = cPos.y - 2.56;
        const eyeZ = cPos.z + fz * 1.45;
        const fpPitch = THREE.MathUtils.clamp(this.camPitch, -0.68, 0.85);
        const cp = Math.cos(fpPitch);
        this.camera.position.set(eyeX, eyeY, eyeZ);
        _camTarget.set(
          eyeX + Math.sin(this.camYaw) * cp * 24,
          eyeY - Math.sin(fpPitch) * 24,
          eyeZ + Math.cos(this.camYaw) * cp * 24
        );
        this.camera.lookAt(_camTarget);
        return;
      }
      if (this.cameraMode === 'hood') {
        const yaw = leadCar.rotation.y;
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);
        this.camera.position.set(cPos.x + fx * 2.55, cPos.y - 2.56, cPos.z + fz * 2.55);
        _camTarget.set(cPos.x + fx * 38, cPos.y - 5.2, cPos.z + fz * 38);
        this.camera.lookAt(_camTarget);
        return;
      }
      const dist = this.cameraMode === 'far_chase' ? 28 : 18.5;
      _camTarget.set(cPos.x, cPos.y - 2.6, cPos.z);
      const horizDist = dist * Math.cos(this.camPitch);
      const vertDist = dist * Math.sin(this.camPitch);
      _camOffset.set(-Math.sin(this.camYaw) * horizDist, vertDist, -Math.cos(this.camYaw) * horizDist);
      const rawCcCamY = _camTarget.y + _camOffset.y;
      const minCcCamY = 3.2;
      if (rawCcCamY < minCcCamY) {
        _camTarget.y += (minCcCamY - rawCcCamY) * 1.15;
      }
      this.camera.position.set(
        _camTarget.x + _camOffset.x,
        Math.max(minCcCamY, rawCcCamY),
        _camTarget.z + _camOffset.z
      );
      this.camera.lookAt(_camTarget);
      return;
    }

    if (this.inFerrisWheel || this.activeParkRide) {
      this.restoreHiddenExteriorVehicle();
      const isFerris = this.activeParkRide === 'ferris_wheel' || this.inFerrisWheel;
      const ridePark = this.activeFerrisPark ?? this.world.amusementPark;

      // Inside-gondola panoramic 360° POV when riding the Ferris wheel (default + Hide Karakter; Far Chase still lets you view from outside)
      if (isFerris && (this.hideCharacter || this.cameraMode !== 'far_chase')) {
        const cabinObj = ridePark.ferrisCabins[0] ?? null;
        if (this.hiddenFerrisCabin && this.hiddenFerrisCabin !== cabinObj) {
          this.hiddenFerrisCabin.visible = true;
        }
        if (cabinObj) {
          cabinObj.visible = false;
          this.hiddenFerrisCabin = cabinObj;
        }
        this.playerRig.root.visible = false;

        const hubAngle = ridePark.ferrisWheelHub.rotation.z;
        _ferrisCabinPos.set(
          ridePark.ferrisCenterWorld.x + Math.cos(hubAngle) * ridePark.ferrisRadius,
          ridePark.ferrisCenterWorld.y + Math.sin(hubAngle) * ridePark.ferrisRadius,
          ridePark.ferrisCenterWorld.z
        );
        const eyePos = this.cockpitSystem.syncFerrisCabin({
          cabinWorldPos: _ferrisCabinPos,
          isNight: isNightNow,
          elapsed: this.elapsedTime,
        });
        const fpPitch = THREE.MathUtils.clamp(this.camPitch, -0.72, 0.85);
        const cp = Math.cos(fpPitch);
        this.camera.position.copy(eyePos);
        _camTarget.set(
          eyePos.x + Math.sin(this.camYaw) * cp * 24,
          eyePos.y - Math.sin(fpPitch) * 24,
          eyePos.z + Math.cos(this.camYaw) * cp * 24
        );
        this.camera.lookAt(_camTarget);
        return;
      }

      this.restoreHiddenFerrisCabin();
      this.cockpitSystem?.hide();

      // First-person POV for carousel, swing, and pirate ship when Hide Karakter is ON
      if (!isFerris && this.hideCharacter) {
        this.playerRig.root.visible = false;
        const eyeX = this.playerPos.x;
        const eyeY = this.playerPos.y + 1.18;
        const eyeZ = this.playerPos.z;
        const fpPitch = THREE.MathUtils.clamp(this.camPitch, -0.68, 0.82);
        const cp = Math.cos(fpPitch);
        this.camera.position.set(eyeX, eyeY, eyeZ);
        _camTarget.set(
          eyeX + Math.sin(this.camYaw) * cp * 20,
          eyeY - Math.sin(fpPitch) * 20,
          eyeZ + Math.cos(this.camYaw) * cp * 20
        );
        this.camera.lookAt(_camTarget);
        return;
      }

      if (!isFerris) {
        this.playerRig.root.visible = true;
      }

      const isHalfPipe = this.activeParkRide === 'halfpipe';
      const isSlide = this.activeParkRide === 'giant_slide';
      const dist = isFerris
        ? this.cameraMode === 'far_chase'
          ? 24
          : 15
        : isHalfPipe
        ? this.cameraMode === 'far_chase'
          ? 15.5
          : 11.2
        : isSlide
        ? this.cameraMode === 'far_chase'
          ? 9.5
          : 6.2
        : this.cameraMode === 'far_chase'
        ? 13.5
        : 8.8;
      _camTarget.set(
        isHalfPipe ? this.world.halfPipeDef.centerX + this.halfPipeS * 0.45 : this.playerPos.x,
        this.playerPos.y + (isFerris ? 0.4 : isHalfPipe ? 0.85 : 1.05),
        this.playerPos.z
      );
      const horizDist = dist * Math.cos(this.camPitch);
      const vertDist = dist * Math.sin(this.camPitch);
      _camOffset.set(-Math.sin(this.camYaw) * horizDist, vertDist, -Math.cos(this.camYaw) * horizDist);
      const parkFloorY = (isHalfPipe ? this.world.halfPipeDef.baseY : this.activeFerrisPark?.worldOrigin.y ?? 0) + 0.85;
      const rawRideCamY = _camTarget.y + _camOffset.y;
      if (rawRideCamY < parkFloorY) {
        _camTarget.y += (parkFloorY - rawRideCamY) * 1.25;
      }
      this.camera.position.set(
        _camTarget.x + _camOffset.x,
        Math.max(parkFloorY, rawRideCamY),
        _camTarget.z + _camOffset.z
      );
      this.camera.lookAt(_camTarget);
      return;
    }

    this.restoreHiddenFerrisCabin();

    const ridingDriver = this.ridingDriverUid ? this.remotePlayers.get(this.ridingDriverUid) : undefined;
    const ridingValid =
      Boolean(ridingDriver && ridingDriver.root.visible && ridingDriver.vehicleType && ridingDriver.vehicleMesh);

    const targetObjPos = this.activeVehicle
      ? this.activeVehicle.group.position
      : ridingValid
      ? ridingDriver!.currentPos
      : this.playerPos;

    // First-Person Cockpit POV when Hide Karakter is ON while driving any vehicle
    if (this.activeVehicle && this.hideCharacter) {
      const v = this.activeVehicle;
      if (this.hiddenExteriorVehicle && this.hiddenExteriorVehicle !== v) {
        this.hiddenExteriorVehicle.group.visible = true;
      }
      v.group.visible = false;
      this.hiddenExteriorVehicle = v;
      this.playerRig.root.visible = false;

      const eyePos = this.cockpitSystem.syncVehicleCockpit({
        vehicleType: v.type,
        paintColor: v.paintColor,
        worldPos: v.group.position,
        heading: v.group.rotation.y,
        pitch: v.group.rotation.x + v.bodyGroup.rotation.x,
        roll: v.group.rotation.z + v.bodyGroup.rotation.z,
        steering: v.steering,
        speedKmh: Math.abs(v.speed) * 3.6,
        fuel: v.fuel,
        isNight: isNightNow,
        elapsed: this.elapsedTime,
        altitude: v.type === 'helicopter' ? this.hudState.altitude : undefined,
      });

      const cockpitKind = classifyVehicleCockpit(v.type);
      const maxHeadYaw = cockpitKind === 'car' ? 1.48 : cockpitKind === 'helicopter' ? 1.95 : 2.08;
      let relYaw = this.camYaw - v.group.rotation.y;
      while (relYaw > Math.PI) relYaw -= Math.PI * 2;
      while (relYaw < -Math.PI) relYaw += Math.PI * 2;
      if (relYaw > maxHeadYaw) {
        relYaw = maxHeadYaw;
        this.camYaw = v.group.rotation.y + relYaw;
      } else if (relYaw < -maxHeadYaw) {
        relYaw = -maxHeadYaw;
        this.camYaw = v.group.rotation.y + relYaw;
      }

      const lookYaw = v.group.rotation.y + relYaw;
      const lookPitch =
        cockpitKind === 'helicopter'
          ? THREE.MathUtils.clamp(this.camPitch, -0.45, 0.78)
          : THREE.MathUtils.clamp(this.camPitch, -0.45, 0.52);
      const cp = Math.cos(lookPitch);
      this.camera.position.copy(eyePos);
      _camTarget.set(
        eyePos.x + Math.sin(lookYaw) * cp * 24,
        eyePos.y - Math.sin(lookPitch) * 24,
        eyePos.z + Math.cos(lookYaw) * cp * 24
      );
      this.camera.lookAt(_camTarget);
      return;
    }

    this.restoreHiddenExteriorVehicle();
    this.cockpitSystem?.hide();

    // First-Person On-Foot / Bench / Fishing POV when Hide Karakter is ON
    if (!this.activeVehicle && !ridingValid && this.hideCharacter) {
      this.playerRig.root.visible = false;
      const walkBob =
        this.playerIsMovingNow && this.isGrounded && !this.sittingBench
          ? Math.sin(this.walkAnimTime * 2.0) * (this.effectiveSprint ? 0.042 : 0.024)
          : 0;
      const eyeY = this.sittingBench
        ? this.sittingBench.y + 1.08
        : this.playerPos.y + 1.82 + walkBob;
      const fpPitch = THREE.MathUtils.clamp(this.camPitch, -0.72, 0.88);
      const cp = Math.cos(fpPitch);
      this.camera.position.set(this.playerPos.x, eyeY, this.playerPos.z);
      _camTarget.set(
        this.playerPos.x + Math.sin(this.camYaw) * cp * 22,
        eyeY - Math.sin(fpPitch) * 22,
        this.playerPos.z + Math.cos(this.camYaw) * cp * 22
      );
      this.camera.lookAt(_camTarget);
      return;
    }

    if (this.playerRig) {
      if (!this.activeVehicle && !ridingValid && !this.inTrain && !this.inExpressTrain && !this.inCableCar && !this.inFerrisWheel && !this.activeParkRide) {
        if (this.playerRig.root.parent !== this.scene) {
          this.playerRig.root.parent?.remove(this.playerRig.root);
          this.scene.add(this.playerRig.root);
        }
        this.playerRig.root.scale.setScalar((this.playerRig.root.userData.baseScale as number) || CHARACTER_WORLD_SCALE);
        if (!this.sittingBench) {
          this.playerRig.root.position.copy(this.playerPos);
        }
      }
      const shouldShowRig = ridingValid
        ? !this.hideCharacter
        : !this.activeVehicle ||
          (this.activeVehicle.hasOpenCabin &&
            !(this.activeVehicle.type === 'helicopter' && this.cameraMode === 'hood'));
      this.playerRig.root.visible = shouldShowRig;
    }

    if (this.activeVehicle && this.cameraMode === 'hood') {
      const heading = this.activeVehicle.group.rotation.y;
      const vehPitch = this.activeVehicle.group.rotation.x + this.activeVehicle.bodyGroup.rotation.x;
      const isBox = this.activeVehicle.type === 'boxtruck';
      const isBus = this.activeVehicle.type === 'bus' || this.activeVehicle.type === 'citybus';
      const isHeli = this.activeVehicle.type === 'helicopter';
      const hoodForward = isHeli ? 2.75 : isBus ? 3.55 : isBox ? 2.18 : 0.8;
      const hoodHeight = isHeli ? 1.58 : isBus ? 2.18 : isBox ? 1.98 : 1.65;
      _desiredCamPos.set(
        targetObjPos.x + Math.sin(heading) * hoodForward,
        targetObjPos.y + hoodHeight - Math.sin(vehPitch) * hoodForward,
        targetObjPos.z + Math.cos(heading) * hoodForward
      );
      _camTarget.set(
        targetObjPos.x + Math.sin(heading) * 18,
        targetObjPos.y + (isHeli ? 0.65 : isBus ? 2.0 : isBox ? 1.7 : 1.4) - Math.sin(vehPitch) * 18,
        targetObjPos.z + Math.cos(heading) * 18
      );
      this.camera.position.lerp(_desiredCamPos, Math.min(1, dt * 16));
      this.camera.lookAt(_camTarget);
      return;
    }

    const allInteriors = this.getActiveInteriors();
    const activeInterior = allInteriors.find(
      (room) =>
        targetObjPos.x >= room.minX &&
        targetObjPos.x <= room.maxX &&
        targetObjPos.z >= room.minZ &&
        targetObjPos.z <= room.maxZ &&
        targetObjPos.y >= (room.floorY ?? 0) - 0.5 &&
        targetObjPos.y < room.ceilingY - 0.1
    );

    const camVehType = this.activeVehicle?.type ?? ridingDriver?.vehicleType;
    const isBus = camVehType === 'bus' || camVehType === 'citybus';
    const isHeli = camVehType === 'helicopter';
    const baseDist = camVehType
      ? this.cameraMode === 'far_chase'
        ? isHeli
          ? 18.2
          : isBus
          ? 16.5
          : 13.5
        : isHeli
        ? 13.2
        : isBus
        ? 11.8
        : camVehType === 'boxtruck'
        ? 10.4
        : 9.2
      : this.cameraMode === 'far_chase'
      ? 9.5
      : 6.4;
    const dist = activeInterior ? 3.5 : baseDist;
    const effectivePitch = activeInterior
      ? THREE.MathUtils.clamp(this.camPitch, -0.22, 0.34)
      : this.camPitch;

    const heightOffset = this.activeVehicle
      ? isHeli
        ? 2.75
        : isBus
        ? 2.85
        : this.activeVehicle.type === 'boxtruck'
        ? 2.65
        : 2.1
      : activeInterior
      ? 1.72
      : 1.85;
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
      const minInY = targetObjPos.y + 0.78;
      if (_desiredCamPos.y < minInY) {
        const lift = minInY - _desiredCamPos.y;
        _desiredCamPos.y = minInY;
        _camTarget.y = Math.min(activeInterior.ceilingY - 0.35, _camTarget.y + lift * 1.1);
      }
      _desiredCamPos.y = Math.min(_desiredCamPos.y, activeInterior.ceilingY - 0.45);
    } else {
      const minGroundAtCam = this.getActiveGroundHeight(_desiredCamPos.x, _desiredCamPos.z, targetObjPos.y) + 0.52;
      if (_desiredCamPos.y < minGroundAtCam) {
        // When tilting upward toward the sky, keep camera safely above ground and smoothly lift the look target skyward
        const skyDeficit = minGroundAtCam - _desiredCamPos.y;
        _desiredCamPos.y = minGroundAtCam;
        _camTarget.y += skyDeficit * 1.38;
      }
      // Keep camera smoothly inside the underground dark box tunnel ceiling when descending below ground
      if (
        this.worldMode === 'adventure_city' &&
        targetObjPos.y < -2.0 &&
        targetObjPos.x > -162 &&
        targetObjPos.x < -129 &&
        Math.abs(targetObjPos.z - 72) < 7.5 &&
        _desiredCamPos.x < -130.5
      ) {
        _desiredCamPos.y = Math.min(_desiredCamPos.y, 0.15);
      }
    }

    const dampLambda = this.activeVehicle ? 10 : 14;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _desiredCamPos.x, dampLambda, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _desiredCamPos.y, dampLambda, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _desiredCamPos.z, dampLambda, dt);
    this.camera.lookAt(_camTarget);
    this.world.chunkManager.updateSubwayStairVisibility(
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
      targetObjPos.x,
      targetObjPos.y,
      targetObjPos.z
    );
  }

  private updateTrafficLights(dt: number) {
    this.trafficTimer = (this.trafficTimer + dt) % 20;
    if (!this.world.chunkManager.isChunkCoordActive(0, 0, 1)) return;

    const t = this.trafficTimer;

    let phase: TrafficLightGroup['phase'] = 'NS_GREEN';
    if (t < 8) phase = 'NS_GREEN';
    else if (t < 10) phase = 'NS_YELLOW';
    else if (t < 18) phase = 'EW_GREEN';
    else phase = 'EW_YELLOW';

    for (let i = 0; i < this.world.trafficLights.length; i++) {
      const tl = this.world.trafficLights[i];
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
    let trainSpeed = this.inTrain && (this.trainSpeedBoost || this.effectiveForward > 0.3) ? 35 : 21.5;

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

      // Check arrival at any of the 8 multi-city stations
      for (const st of TRAIN_STATIONS) {
        const diff = Math.abs(rw.trainDist - st.loopDist);
        const wrapDiff = Math.min(diff, RAIL_LOOP_LENGTH - diff);
        if (wrapDiff < 1.8 && rw.stoppedAtStationId !== st.id) {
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

    const locoSample = sampleRailAtDist(rw.trainDist);
    rw.trainX = locoSample.x;
    rw.trainZ = locoSample.z;

    const cm = this.world.chunkManager;
    const trainInActiveChunk = this.inTrain || cm.isCoordInActiveChunk(locoSample.x, locoSample.z, 1);
    rw.train.group.visible = trainInActiveChunk;

    if (trainInActiveChunk) {
      // Position articulated locomotive + all passenger wagons smoothly along closed loop (including gentle viaduct pitch)
      const samplePitch = (distAlong: number): number => {
        const ahead = sampleRailAtDist(distAlong + 4.5);
        const behind = sampleRailAtDist(distAlong - 4.5);
        const yA = getRailBridgeY(ahead.x, ahead.z);
        const yB = getRailBridgeY(behind.x, behind.z);
        return Math.atan2(yA - yB, 9.0);
      };

      const locoY = getRailBridgeY(locoSample.x, locoSample.z);
      rw.train.loco.position.set(locoSample.x, locoY, locoSample.z);
      rw.train.loco.rotation.order = 'YXZ';
      rw.train.loco.rotation.y = locoSample.yaw;
      rw.train.loco.rotation.z = samplePitch(rw.trainDist);

      let w1Sample = locoSample;
      let w1Y = locoY;
      for (let wi = 0; wi < rw.train.wagons.length; wi++) {
        const wDist = rw.trainDist - (wi + 1) * 12.2;
        const wSample = sampleRailAtDist(wDist);
        const wY = getRailBridgeY(wSample.x, wSample.z);
        const wagon = rw.train.wagons[wi];
        wagon.position.set(wSample.x, wY, wSample.z);
        wagon.rotation.order = 'YXZ';
        wagon.rotation.y = wSample.yaw;
        wagon.rotation.z = samplePitch(wDist);
        if (wi === 0) {
          w1Sample = wSample;
          w1Y = wY;
        }
      }

      if (trainSpeed > 0) {
        const wheelSpin = (trainSpeed * dt) / 0.28;
        for (let ai = 0; ai < rw.train.wheels.length; ai++) {
          rw.train.wheels[ai].rotation.z -= wheelSpin;
        }
      }

      if (this.inTrain) {
        this.playerPos.set(w1Sample.x, w1Y + 1.65, w1Sample.z);
        this.playerYaw = w1Sample.yaw + Math.PI / 2;
        this.hudState.speedKmh = Math.round(trainSpeed * 3.6);
      }
    }

    // Core City level crossings warning lights & gates when train crosses [-95..75] on Z = -70
    const crossingActive = cm.isCoordInActiveChunk(0, -70, 1);
    const warningActive =
      crossingActive &&
      ((Math.abs(locoSample.z + 70) < 16 && locoSample.x > -105 && locoSample.x < 85) ||
        (Math.abs(locoSample.z + 70) < 28 && locoSample.x > -120 && locoSample.x < 100));

    rw.isGateClosed = warningActive;
    this.hudState.trainWarning = warningActive;

    if (!crossingActive) return;

    if (warningActive && Math.abs(this.playerPos.z - rw.railZ) < 42 && Math.abs(this.playerPos.x) < 65) {
      soundSystem.playRailwayBell();
    }

    const phase = Math.floor(performance.now() * 0.0045) % 2;
    for (let i = 0; i < rw.warningLights.length; i++) {
      rw.warningLights[i].emissiveIntensity = warningActive ? (i % 2 === phase ? 2.8 : 0.15) : 0.08;
    }

    for (let i = 0; i < rw.gateArms.length; i++) {
      const arm = rw.gateArms[i];
      const dir = arm.userData.dir || 1;
      const targetRot = warningActive ? 0 : dir * (Math.PI / 2.2);
      arm.rotation.z = THREE.MathUtils.damp(arm.rotation.z, targetRot, 5, dt);
    }
  }

  private updateExpressRailway(dt: number) {
    const exRw = this.world.expressRailway;
    let trainSpeed =
      this.inExpressTrain && (this.expressTrainSpeedBoost || this.effectiveForward > 0.3) ? 68.0 : 38.0;

    if (exRw.dwellTimer > 0) {
      if (this.inExpressTrain && this.effectiveForward > 0.4) {
        exRw.dwellTimer = 0;
      } else {
        exRw.dwellTimer = Math.max(0, exRw.dwellTimer - dt);
        trainSpeed = 0;
      }
    }

    if (trainSpeed > 0) {
      exRw.trainDist = (exRw.trainDist + trainSpeed * dt) % EXPRESS_RAIL_LOOP_LENGTH;

      for (const st of EXPRESS_RAIL_STATIONS) {
        const diff = Math.abs(exRw.trainDist - st.loopDist);
        const wrapDiff = Math.min(diff, EXPRESS_RAIL_LOOP_LENGTH - diff);
        if (wrapDiff < 2.6 && exRw.stoppedAtStationId !== st.id) {
          exRw.stoppedAtStationId = st.id;
          exRw.dwellTimer = 4.2;
          if (this.inExpressTrain) {
            this.hudState.expressTrainStationName = st.name;
            soundSystem.playTrainHorn();
            this.showNotification(`Tiba di ${st.name} · Tekan E untuk Turun`);
          } else if (Math.hypot(this.playerPos.x - st.x, this.playerPos.z - st.z) < 60) {
            soundSystem.playTrainHorn();
          }
          break;
        } else if (wrapDiff > 20 && exRw.stoppedAtStationId === st.id) {
          exRw.stoppedAtStationId = null;
        }
      }
    }

    const locoSample = sampleExpressRailAtDist(exRw.trainDist);
    exRw.trainX = locoSample.x;
    exRw.trainY = locoSample.y;
    exRw.trainZ = locoSample.z;

    const cm = this.world.chunkManager;
    const trainInActiveChunk =
      this.inExpressTrain || cm.isCoordInActiveChunk(locoSample.x, locoSample.z, 1);
    exRw.train.group.visible = trainInActiveChunk;

    if (trainInActiveChunk) {
      exRw.train.loco.position.set(locoSample.x, locoSample.y + 0.16, locoSample.z);
      exRw.train.loco.rotation.order = 'YXZ';
      exRw.train.loco.rotation.y = locoSample.yaw;
      exRw.train.loco.rotation.z = locoSample.pitch;

      let w1Sample = locoSample;
      for (let wi = 0; wi < exRw.train.wagons.length; wi++) {
        const wSample = sampleExpressRailAtDist(exRw.trainDist - (wi + 1) * 12.2);
        const wagon = exRw.train.wagons[wi];
        wagon.position.set(wSample.x, wSample.y + 0.16, wSample.z);
        wagon.rotation.order = 'YXZ';
        wagon.rotation.y = wSample.yaw;
        wagon.rotation.z = wSample.pitch;
        if (wi === 0) {
          w1Sample = wSample;
        }
      }

      if (trainSpeed > 0) {
        const wheelSpin = (trainSpeed * dt) / 0.27;
        for (let ai = 0; ai < exRw.train.wheels.length; ai++) {
          exRw.train.wheels[ai].rotation.z -= wheelSpin;
        }
      }

      if (this.inExpressTrain) {
        this.playerPos.set(w1Sample.x, w1Sample.y + 1.8, w1Sample.z);
        this.playerYaw = w1Sample.yaw + Math.PI / 2;
        this.hudState.speedKmh = Math.round(trainSpeed * 3.6);
      }
    }
  }

  private updateCableCar(dt: number) {
    const cc = this.world.cableCar;
    const loopLen = getMonorailLoopLength();
    let monoSpeed = this.inCableCar && (this.cableCarSpeedBoost || this.effectiveForward > 0.3) ? 34.0 : 20.5;

    if (cc.dwellTimer > 0) {
      if (this.inCableCar && this.effectiveForward > 0.4) {
        cc.dwellTimer = 0;
      } else {
        cc.dwellTimer = Math.max(0, cc.dwellTimer - dt);
        monoSpeed = 0;
      }
    }

    if (monoSpeed > 0) {
      for (let i = 0; i < cc.trainDists.length; i++) {
        cc.trainDists[i] = (cc.trainDists[i] + monoSpeed * dt) % loopLen;
      }

      const activeDist = cc.trainDists[cc.activeTrainIdx];
      for (const st of CABLE_CAR_STATIONS) {
        const diff = Math.abs(activeDist - st.loopDist);
        const wrapDiff = Math.min(diff, loopLen - diff);
        if (wrapDiff < 2.2 && cc.stoppedAtStationId !== st.id) {
          cc.stoppedAtStationId = st.id;
          cc.dwellTimer = 3.0;
          if (this.inCableCar) {
            this.hudState.cableCarStationName = st.name;
            soundSystem.playBikeBell();
            this.showNotification(`Tiba di ${st.name} (Berhenti sejenak · Tekan E untuk Turun)`);
          }
          break;
        } else if (wrapDiff > 18 && cc.stoppedAtStationId === st.id) {
          cc.stoppedAtStationId = null;
        }
      }
    }

    const cm = this.world.chunkManager;
    const carSpacing = 9.35;
    for (let i = 0; i < cc.trains.length; i++) {
      const tr = cc.trains[i];
      const leadDist = cc.trainDists[i];
      const leadS = sampleCableCarAtDist(leadDist);

      if (i === cc.activeTrainIdx) {
        cc.leadX = leadS.x;
        cc.leadY = leadS.y;
        cc.leadZ = leadS.z;
      }

      const trainVisible =
        (this.inCableCar && i === cc.activeTrainIdx) || cm.isCoordInActiveChunk(leadS.x, leadS.z, 1);
      tr.group.visible = trainVisible;
      if (!trainVisible) continue;

      for (let c = 0; c < tr.cars.length; c++) {
        const s = c === 0 ? leadS : sampleCableCarAtDist(leadDist - c * carSpacing);
        tr.cars[c].position.set(s.x, s.y, s.z);
        tr.cars[c].rotation.y = s.yaw;
        // Subtle aerodynamic sway beneath the overhead box-girder guideway
        tr.carPivots[c].rotation.z = Math.sin(this.elapsedTime * 1.3 + i * 2.1 + c * 0.4) * 0.018;

        if (i === cc.activeTrainIdx && c === 0 && this.inCableCar) {
          this.playerPos.set(s.x, s.y - 2.9, s.z);
          this.playerYaw = s.yaw;
          this.hudState.speedKmh = Math.round(monoSpeed * 3.6);
        }
      }
    }
  }

  private updateNPCs(dt: number) {
    const cm = this.world.chunkManager;
    const popFraction = this.getPopulationFraction();

    // 1. Relocate dynamic infinite-world parked vehicles cleanly inside active chunks & gate all parked vehicles by chunk
    this.chunkVehicleSyncTimer += dt;
    this.syncChunkParkedVehicles(false);

    this.outerRelocateTimer += dt;
    const doRelocatePass = this.outerRelocateTimer >= 0.9;
    if (doRelocatePass) {
      this.outerRelocateTimer = 0;

      for (const pv of this.dynamicParkedVehicles) {
        if (pv === this.activeVehicle || pv.awaitingAutoReturn) continue;
        const meta = this.parkedAmbientMeta.get(pv);
        if (meta && meta.popRank >= popFraction) {
          pv.group.visible = false;
          continue;
        }
        if (!cm.isCoordInActiveChunk(pv.group.position.x, pv.group.position.z, 0)) {
          const pt = sampleNearbyRoadPoint(this.playerPos.x, this.playerPos.z, 36, 130);
          if (pt) {
            const rx = -Math.cos(pt.yaw);
            const rz = Math.sin(pt.yaw);
            const parkRad = Math.max(pv.halfWidth, pv.halfLength * 0.72) + 0.55;
            let clearSpot = this.findClearParkedSpot(pt.x + rx * 8.8, pt.z + rz * 8.8, pt.yaw, parkRad, pv, true);
            if (!clearSpot) {
              clearSpot = this.findClearParkedSpot(pt.x - rx * 8.8, pt.z - rz * 8.8, pt.yaw, parkRad, pv, true);
            }
            if (clearSpot && cm.isCoordInActiveChunk(clearSpot.x, clearSpot.z, 0)) {
              const newY = this.world.getGroundHeight(clearSpot.x, clearSpot.z);
              const pSlope = this.computeRoadSlopeAlignment(clearSpot.x, clearSpot.z, newY, pt.yaw, pv.halfLength, pv.halfWidth);
              pv.group.position.set(clearSpot.x, pSlope.supportY, clearSpot.z);
              pv.group.rotation.y = pt.yaw;
              pv.group.rotation.x = pSlope.pitch;
              pv.group.rotation.z = pSlope.roll;
              pv.homeOrigin = { x: clearSpot.x, y: pSlope.supportY, z: clearSpot.z, rot: pt.yaw };
            }
          }
        }
      }

      // Sync chunk visibility + green-lawn & anti-overlap guard for active parked vehicles
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (v.isNpcTraffic) continue;
        if (v === this.activeVehicle || v.awaitingAutoReturn) {
          v.group.visible = true;
          continue;
        }
        const vx = v.group.position.x;
        const vz = v.group.position.z;
        const meta = this.parkedAmbientMeta.get(v);
        const allowedByPop = !meta?.isOuter || meta.popRank < popFraction;
        const inActiveChunk = v.chunkSlotKey ? true : cm.isCoordInActiveChunk(vx, vz, 0);
        v.group.visible = allowedByPop && inActiveChunk;
        if (!v.group.visible || v.chunkSlotKey || v.type === 'boat' || v.type === 'jetski') continue;

        if (Math.hypot(vx - this.playerPos.x, vz - this.playerPos.z) > 185) continue;
        if (v.type === 'bus') {
          v.group.position.y = this.world.getGroundHeight(vx, vz, v.group.position.y);
          continue;
        }
        const parkRad = Math.max(v.halfWidth, v.halfLength * 0.72) + 0.45;
        const lawnPad = Math.max(0.65, parkRad * 0.72);
        const onRoad = this.isPointOnRoadOrSidewalk(vx, vz, lawnPad);
        const colliding = this.checkCollision(vx, vz, parkRad);
        const nearSubwayStairs = isNearUndergroundStationEntrance(vx, vz, 22);
        if (onRoad || colliding || nearSubwayStairs) {
          const clearSpot = this.findClearParkedSpot(vx, vz, v.group.rotation.y, parkRad + 0.1, v, true);
          if (clearSpot) {
            const newY = this.world.getGroundHeight(clearSpot.x, clearSpot.z);
            v.group.position.set(clearSpot.x, newY, clearSpot.z);
            v.homeOrigin = { x: clearSpot.x, y: newY, z: clearSpot.z, rot: v.group.rotation.y };
          }
        }
      }
    }

    // 2. Pedestrians (Chunk-gated & scaled by populationDensity)
    for (let i = 0; i < this.pedestrians.length; i++) {
      const ped = this.pedestrians[i];
      if ((ped.popRank ?? 0) >= popFraction) {
        ped.rig.root.visible = false;
        continue;
      }
      if (ped.isDynamicOuter) {
        const inChunk = cm.isCoordInActiveChunk(ped.x, ped.z, 0);
        const needsRelocate = !ped.active || !inChunk;
        if (needsRelocate) {
          ped.relocateCooldown = (ped.relocateCooldown ?? 0) - dt;
          if (ped.relocateCooldown <= 0) {
            ped.relocateCooldown = 1.15;
            const pt = sampleNearbyRoadPoint(
              this.playerPos.x,
              this.playerPos.z,
              24,
              125,
              Math.floor(Math.random() * 999),
              Boolean(ped.urbanOnly)
            );
            if (pt) {
              const sideSign = Math.random() > 0.5 ? 1 : -1;
              const nx = pt.x + Math.cos(pt.yaw) * 6.2 * sideSign;
              const nz = pt.z - Math.sin(pt.yaw) * 6.2 * sideSign;
              if (!getWaterSurfaceAndDepth(nx, nz).inWater && cm.isCoordInActiveChunk(nx, nz, 0)) {
                ped.anchorX = nx;
                ped.anchorZ = nz;
                ped.dirX = Math.sin(pt.yaw);
                ped.dirZ = Math.cos(pt.yaw);
                ped.patrolOffset = 0;
                ped.patrolSpan = 15;
                ped.x = nx;
                ped.z = nz;
                ped.active = true;
              } else if (ped.urbanOnly) {
                ped.active = false;
              }
            } else {
              ped.active = false;
            }
          }
        }

        if (!ped.active || !cm.isCoordInActiveChunk(ped.x, ped.z, 0)) {
          ped.rig.root.visible = false;
          continue;
        }
        if (this.isMobileDevice && Math.hypot(ped.x - this.playerPos.x, ped.z - this.playerPos.z) > 90) {
          ped.rig.root.visible = false;
          continue;
        }

        const span = ped.patrolSpan ?? 15;
        ped.patrolOffset = (ped.patrolOffset ?? 0) + ped.dir * ped.speed * dt;
        if (ped.patrolOffset > span) {
          ped.patrolOffset = span;
          ped.dir = -1;
        } else if (ped.patrolOffset < -span) {
          ped.patrolOffset = -span;
          ped.dir = 1;
        }
        const dx = ped.dirX ?? 0;
        const dz = ped.dirZ ?? 1;
        ped.x = (ped.anchorX ?? ped.x) + dx * ped.patrolOffset;
        ped.z = (ped.anchorZ ?? ped.z) + dz * ped.patrolOffset;
        ped.rig.root.rotation.y = Math.atan2(dx * ped.dir, dz * ped.dir);
        ped.rig.root.visible = true;
      } else {
        if (!cm.isCoordInActiveChunk(ped.x, ped.z, 0)) {
          ped.rig.root.visible = false;
          continue;
        }
        if (this.isMobileDevice && Math.hypot(ped.x - this.playerPos.x, ped.z - this.playerPos.z) > 90) {
          ped.rig.root.visible = false;
          continue;
        }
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
        ped.rig.root.visible = true;
      }

      ped.rig.root.position.set(ped.x, this.world.getGroundHeight(ped.x, ped.z), ped.z);

      ped.walkPhase += dt * 7;
      const sw = Math.sin(ped.walkPhase) * 0.45;
      ped.rig.leftLegPivot.rotation.x = sw;
      ped.rig.rightLegPivot.rotation.x = -sw;
      ped.rig.leftArmPivot.rotation.x = -sw * 0.7;
      ped.rig.rightArmPivot.rotation.x = sw * 0.7;
    }

    // 3. NPC Traffic Cars, Motorbikes, Scooters & Cyclists (Chunk-pooled + Population-scaled)
    const mainTL = this.world.trafficLights[0];
    const pcx = Math.floor(this.playerPos.x / CHUNK_SIZE);
    const pcz = Math.floor(this.playerPos.z / CHUNK_SIZE);
    const roadChunkKey = `${pcx},${pcz}`;
    if (roadChunkKey !== this.cachedRoadSegsChunkKey) {
      this.cachedRoadSegsChunkKey = roadChunkKey;
      this.cachedRoadSegs = getActiveRoadSegmentsNear(this.playerPos.x, this.playerPos.z);
    }
    const nearbyRoadSegs = this.cachedRoadSegs;

    this.npcSpeedByVeh.clear();
    for (let i = 0; i < this.npcCars.length; i++) {
      const nc = this.npcCars[i];
      if (!nc.vehicle.group.visible) continue;
      this.npcSpeedByVeh.set(nc.vehicle, nc.lastSpeed ?? nc.speed);
    }
    const npcSpeedByVeh = this.npcSpeedByVeh;

    const getOtherSpeed = (other: VehicleInstance): number => {
      if (other === this.activeVehicle) return Math.abs(other.speed);
      if (npcSpeedByVeh.has(other)) return npcSpeedByVeh.get(other) ?? 0;
      return 0; // Parked playable vehicle = stationary
    };

    const isSideLaneFree = (
      selfVeh: VehicleInstance,
      cx: number,
      cz: number,
      fwdX: number,
      fwdZ: number,
      shiftRight: number
    ): boolean => {
      const rx = -fwdZ;
      const rz = fwdX;
      const tx = cx + rx * shiftRight + fwdX * 3.2;
      const tz = cz + rz * shiftRight + fwdZ * 3.2;
      if (this.checkCollision(tx, tz, selfVeh.halfWidth + 0.25)) return false;
      for (const other of this.vehicles) {
        if (other === selfVeh || !other.group.visible) continue;
        if (Math.hypot(other.group.position.x - tx, other.group.position.z - tz) < 3.4) return false;
      }
      for (const nc of this.npcCars) {
        if (nc.vehicle === selfVeh || nc.vehicle.hasNpcRider || !nc.vehicle.group.visible) continue;
        if (Math.hypot(nc.vehicle.group.position.x - tx, nc.vehicle.group.position.z - tz) < 3.4) return false;
      }
      return true;
    };

    const checkPathClearance = (
      selfVeh: VehicleInstance,
      cx: number,
      cz: number,
      fwdX: number,
      fwdZ: number,
      nextX: number,
      nextZ: number,
      nextYaw: number
    ): {
      stop: boolean;
      factor: number;
      needAvoid: boolean;
      preferredDodgeDir: number;
      isHeadOnYield: boolean;
    } => {
      let factor = 1;
      let hardStop = false;
      let needAvoid = false;
      let preferredDodgeDir = 0;
      let isHeadOnYield = false;
      let nearestBlockerAhead = 999;
      const mySpec = this.getVehicleCapsuleSpec(selfVeh);

      const inspectOther = (other: VehicleInstance) => {
        if (other === selfVeh || !other.group.visible) return;
        const ox = other.group.position.x;
        const oz = other.group.position.z;
        const dx = ox - cx;
        const dz = oz - cz;
        const dist = Math.hypot(dx, dz);
        if (dist > 17.5) return;

        const ahead = dx * fwdX + dz * fwdZ;
        // signedRight > 0 => other is to our RIGHT; < 0 => other is to our LEFT
        const signedRight = -dx * fwdZ + dz * fwdX;
        const side = Math.abs(signedRight);
        const otherSpec = this.getVehicleCapsuleSpec(other);
        const safeGap = mySpec.axle + mySpec.radius + otherSpec.axle + otherSpec.radius;

        const overtakingBike = selfVeh.type !== 'bicycle' && other.type === 'bicycle';
        const otherYaw = other.group.rotation.y;
        const otherFwdX = Math.sin(otherYaw);
        const otherFwdZ = Math.cos(otherYaw);
        const fwdDot = fwdX * otherFwdX + fwdZ * otherFwdZ;
        const isHeadOn = fwdDot < -0.42;
        const otherSpeed = getOtherSpeed(other);
        const isStopped = otherSpeed < 1.35;

        // 1. Head-on encounter: strictly ONE vehicle yields & steers aside so neither gets deadlocked!
        if (isHeadOn && ahead > 0 && ahead < safeGap + 12.5 && side < mySpec.radius + otherSpec.radius + 1.1) {
          const iMustYield = other === this.activeVehicle || selfVeh.id > other.id;
          if (iMustYield) {
            if (ahead < nearestBlockerAhead) {
              nearestBlockerAhead = ahead;
              needAvoid = true;
              isHeadOnYield = true;
              // Steer away from oncoming vehicle (prefer right side +1 when dead center)
              preferredDodgeDir = signedRight > 0.35 ? -1 : 1;
            }
            factor = Math.min(factor, ahead < safeGap + 2.5 ? 0.55 : 0.78);
          } else if (ahead < safeGap + 1.2 && side < mySpec.radius + otherSpec.radius + 0.15) {
            // Non-yielding vehicle only gives a tiny courtesy nudge if already nose-to-nose
            factor = Math.min(factor, 0.55);
          }
        }

        // 2. Stopped or very slow vehicle blocking our lane ahead -> immediately swerve around it instead of halting!
        const sideLimit = overtakingBike
          ? mySpec.radius + otherSpec.radius - 0.14
          : mySpec.radius + otherSpec.radius + 0.62;
        if (!isHeadOn && ahead > 0 && ahead < safeGap + 11.5 && side < sideLimit) {
          if (isStopped || ahead < safeGap + 4.5) {
            if (ahead < nearestBlockerAhead) {
              nearestBlockerAhead = ahead;
              needAvoid = true;
              // Prefer overtaking on the left (-1) when obstacle sits in right lane, else dodge opposite side
              preferredDodgeDir = signedRight >= -0.25 ? -1 : 1;
            }
            factor = Math.min(factor, isStopped ? 0.75 : 0.65);
          } else {
            factor = Math.min(factor, 0.72);
          }
        }

        // 3. Last-resort immediate physical anti-overlap guard (only stops if literally touching on this step)
        const overlapPad = overtakingBike || needAvoid ? 0.04 : 0.22;
        if (this.vehiclesWouldOverlap(nextX, nextZ, nextYaw, selfVeh, ox, oz, otherYaw, other, overlapPad)) {
          const nextDist = Math.hypot(ox - nextX, oz - nextZ);
          if (nextDist < dist - 0.01) {
            hardStop = true;
            if (!needAvoid) {
              needAvoid = true;
              preferredDodgeDir = signedRight >= 0 ? -1 : 1;
            }
          }
        }
      };

      for (const v of this.vehicles) {
        inspectOther(v);
      }
      for (const nc of this.npcCars) {
        if (nc.vehicle.hasNpcRider || nc.vehicle.isNpcTraffic) continue;
        inspectOther(nc.vehicle);
      }
      return {
        stop: hardStop,
        factor: hardStop ? 0 : factor,
        needAvoid,
        preferredDodgeDir,
        isHeadOnYield,
      };
    };

    const assignSegFromPoint = (car: NPCCar, px: number, pz: number, yawHint: number) => {
      const fx = Math.sin(yawHint);
      const fz = Math.cos(yawHint);
      let best: RoadSeg | null = null;
      let bestScore = -1e9;
      for (const s of nearbyRoadSegs) {
        if (s.len < 4) continue;
        const d = Math.hypot(s.mx - px, s.mz - pz);
        if (d < 42) {
          const sux = (s.bx - s.ax) / s.len;
          const suz = (s.bz - s.az) / s.len;
          const alignAbs = Math.abs(sux * fx + suz * fz);
          const score = alignAbs * 18 - d;
          if (score > bestScore) {
            bestScore = score;
            best = s;
          }
        }
      }
      if (best) {
        const dot = (best.bx - best.ax) * fx + (best.bz - best.az) * fz;
        car.segAx = best.ax;
        car.segAz = best.az;
        car.segBx = best.bx;
        car.segBz = best.bz;
        car.forwardAlongSeg = dot >= 0;
        car.segIsTunnel = Boolean(best.isTunnel);
      }
    };

    const pMc = getMacroCellCoords(this.playerPos.x, this.playerPos.z);
    let isPlayerNearMetro = false;
    for (let dx = -1; dx <= 1 && !isPlayerNearMetro; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (isMetropolitanMacroCell(pMc.mx + dx, pMc.mz + dz)) {
          isPlayerNearMetro = true;
          break;
        }
      }
    }
    const isCoordInMetro = (x: number, z: number): boolean => {
      const mc = getMacroCellCoords(x, z);
      return isMetropolitanMacroCell(mc.mx, mc.mz);
    };

    const dropShirtPalette = [0xec4899, 0x8b5cf6, 0x14b8a6, 0xf97316, 0xeab308, 0x06b6d4, 0x3b82f6, 0x22c55e];
    const dropPantsPalette = [0x1e293b, 0x334155, 0x1d4ed8, 0x475569, 0x3f3f46, 0x78350f];
    const dropSkinPalette = [0xfde68a, 0xfed7aa, 0xfdba74, 0xe7c39f, 0xd4a373];
    const canDropPassengerType = (vt: VehicleType): boolean =>
      vt === 'sedan' ||
      vt === 'terios' ||
      vt === 'suv' ||
      vt === 'sedan_cabrio' ||
      vt === 'sport' ||
      vt === 'pickup' ||
      vt === 'colt_pickup' ||
      vt === 'jeep_open' ||
      vt === 'citybus';
    const spawnDropoffPassenger = (
      px: number,
      pz: number,
      rightX: number,
      rightZ: number,
      fwdX: number,
      fwdZ: number
    ) => {
      if (this.dropoffPassengers.length >= 14) return;
      const sx = px + rightX * 1.45;
      const sz = pz + rightZ * 1.45;
      if (getWaterSurfaceAndDepth(sx, sz).inWater) return;
      const sy = this.world.getGroundHeight(sx, sz);

      // Find nearest active building elevator with an open front doorway so passengers enter a real lift!
      const allElevs = this.world.getAllActiveElevators();
      let bestElev: (typeof allElevs)[number] | null = null;
      let bestDist = 90;
      for (let ei = 0; ei < allElevs.length; ei++) {
        const ev = allElevs[ei];
        if (ev.entranceX === undefined || ev.entranceZ === undefined) continue;
        if (ev.id.startsWith('elev_hs_')) continue;
        const d = Math.hypot(ev.entranceX - sx, ev.entranceZ - sz);
        if (d < bestDist) {
          bestDist = d;
          bestElev = ev;
        }
      }

      const seed = this.dropoffPassengers.length + Math.floor(this.elapsedTime * 10);
      const rig = createBlockyCharacter(
        dropShirtPalette[seed % dropShirtPalette.length],
        dropPantsPalette[seed % dropPantsPalette.length],
        dropSkinPalette[seed % dropSkinPalette.length],
        false
      );
      const walkSign = Math.random() > 0.5 ? 1 : -1;
      rig.root.position.set(sx, sy, sz);
      rig.root.rotation.y = Math.atan2(rightX, rightZ);
      this.adventureRoot.add(rig.root);
      this.dropoffPassengers.push({
        rig,
        x: sx,
        y: sy,
        z: sz,
        dirX: rightX,
        dirZ: rightZ,
        sidewalkDirX: fwdX * walkSign,
        sidewalkDirZ: fwdZ * walkSign,
        phase: 'to_sidewalk',
        targetDoorX: bestElev?.entranceX,
        targetDoorZ: bestElev?.entranceZ,
        targetLiftX: bestElev?.x,
        targetLiftZ: bestElev?.z,
        enterTimer: 0,
        stuckTimer: 0,
        age: 0,
        maxAge: bestElev ? 48 : 7.5,
        walkPhase: Math.random() * 6,
        speed: 2.0 + Math.random() * 0.65,
      });
    };

    for (const car of this.npcCars) {
      if (this.activeVehicle === car.vehicle || car.vehicle.awaitingAutoReturn) {
        car.vehicle.group.visible = true;
        continue;
      }

      if (car.isMetroRush && !isPlayerNearMetro) {
        car.vehicle.group.visible = false;
        continue;
      }

      if ((car.popRank ?? 0) >= popFraction) {
        car.vehicle.group.visible = false;
        continue;
      }

      if (car.resumeCooldown > 0) {
        car.resumeCooldown = Math.max(0, car.resumeCooldown - dt);
        continue;
      }

      const pos = car.vehicle.group.position;
      const distToPlayer = Math.hypot(pos.x - this.playerPos.x, pos.z - this.playerPos.z);

      if (car.isDynamicOuter) {
        const isBicycle = car.vehicle.type === 'bicycle';
        const needsMetroRespawn = Boolean(car.isMetroRush) && !isCoordInMetro(pos.x, pos.z);
        // Relocate dynamic outer traffic onto a free nearby road lane inside active chunks
        if (!cm.isCoordInActiveChunk(pos.x, pos.z, 0) || car.segAx === undefined || needsMetroRespawn) {
          let placed = false;
          const segCount = nearbyRoadSegs.length;
          if (segCount > 0) {
            const startIdx = Math.floor(Math.random() * segCount);
            const minSpawnD = car.isMetroRush ? 18 : 28;
            const maxSpawnD = car.isMetroRush ? 185 : 175;
            const spotClearR = car.isMetroRush ? 7.5 : 12;
            for (let k = 0; k < segCount; k++) {
              const s = nearbyRoadSegs[(startIdx + k) % segCount];
              if (s.len < 6) continue;
              if (!cm.isCoordInActiveChunk(s.mx, s.mz, 0)) continue;
              const sInMetro = isCoordInMetro(s.mx, s.mz);
              if (car.isMetroRush && !sInMetro) continue;
              const dP = Math.hypot(s.mx - this.playerPos.x, s.mz - this.playerPos.z);
              if (dP < minSpawnD || dP > maxSpawnD) continue;
              const fwd = Math.random() > 0.5;
              const dux = ((s.bx - s.ax) / s.len) * (fwd ? 1 : -1);
              const duz = ((s.bz - s.az) / s.len) * (fwd ? 1 : -1);
              const laneOff = isBicycle
                ? s.isTunnel
                  ? 3.55
                  : sInMetro
                  ? 3.35
                  : 4.75
                : s.isTunnel
                ? 2.25
                : sInMetro
                ? 2.15
                : 2.6;
              const laneX = s.mx - duz * laneOff;
              const laneZ = s.mz + dux * laneOff;
              if (this.isVehicleSpotClear(laneX, laneZ, spotClearR, car.vehicle)) {
                const yaw = Math.atan2(dux, duz);
                pos.set(laneX, this.world.getGroundHeight(laneX, laneZ), laneZ);
                car.roadYaw = yaw;
                car.vehicle.group.rotation.y = yaw;
                car.segAx = s.ax;
                car.segAz = s.az;
                car.segBx = s.bx;
                car.segBz = s.bz;
                car.forwardAlongSeg = fwd;
                car.segIsTunnel = Boolean(s.isTunnel);
                placed = true;
                break;
              }
            }
          }
          if (!placed && car.isMetroRush && (!cm.isCoordInActiveChunk(pos.x, pos.z, 0) || needsMetroRespawn)) {
            car.vehicle.group.visible = false;
            continue;
          }
          if (!placed && car.segAx === undefined) {
            assignSegFromPoint(car, pos.x, pos.z, car.vehicle.group.rotation.y);
          }
        }

        const isVisible =
          cm.isCoordInActiveChunk(pos.x, pos.z, 0) &&
          (!car.isMetroRush || isCoordInMetro(pos.x, pos.z)) &&
          (!this.isMobileDevice || distToPlayer <= 120);
        car.vehicle.group.visible = isVisible;
        if (!isVisible) continue;

        let activeSegInMetro = isCoordInMetro(pos.x, pos.z);
        let segProj = 0.5;
        let segLenVal = 0;
        let segMidInCity = activeSegInMetro;
        // Strict graph-connected road-segment following (NEVER cuts off-road or through hills!)
        if (car.segAx !== undefined && car.segAz !== undefined && car.segBx !== undefined && car.segBz !== undefined) {
          activeSegInMetro = isCoordInMetro((car.segAx + car.segBx) * 0.5, (car.segAz + car.segBz) * 0.5);
          const fwd = car.forwardAlongSeg ?? true;
          const sx = fwd ? car.segAx : car.segBx;
          const sz = fwd ? car.segAz : car.segBz;
          const ex = fwd ? car.segBx : car.segAx;
          const ez = fwd ? car.segBz : car.segAz;
          const sdx = ex - sx;
          const sdz = ez - sz;
          const sLen = Math.hypot(sdx, sdz) || 1;
          const ux = sdx / sLen;
          const uz = sdz / sLen;
          const rightX = -uz;
          const rightZ = ux;
          const laneOff = isBicycle
            ? car.segIsTunnel
              ? 3.55
              : activeSegInMetro
              ? 3.35
              : 4.75
            : car.segIsTunnel
            ? 2.25
            : activeSegInMetro
            ? 2.15
            : 2.6;

          const rawDistAlong = (pos.x - sx) * ux + (pos.z - sz) * uz;
          const proj = rawDistAlong / sLen;
          const distToEnd = Math.hypot(ex + rightX * laneOff - pos.x, ez + rightZ * laneOff - pos.z);

          // Advance onto next connected road segment when reaching endpoint (with natural city intersection turns!)
          if (
            car.dropState !== 'stopped' &&
            (proj >= 0.9 || rawDistAlong >= sLen - 1.5 || distToEnd < 4.5) &&
            nearbyRoadSegs.length > 0
          ) {
            let bestNext: RoadSeg | null = null;
            let bestNextFwd = true;
            let bestScore = -10;
            const preferTurn = Math.random() < (activeSegInMetro ? 0.42 : 0.34);

            for (const cand of nearbyRoadSegs) {
              if (cand.len < 4) continue;
              if (car.isMetroRush && !isCoordInMetro(cand.mx, cand.mz)) continue;
              const isSame =
                Math.abs(cand.ax - car.segAx) < 0.2 &&
                Math.abs(cand.az - car.segAz) < 0.2 &&
                Math.abs(cand.bx - car.segBx) < 0.2 &&
                Math.abs(cand.bz - car.segBz) < 0.2;
              if (isSame) continue;

              const dA = Math.hypot(cand.ax - ex, cand.az - ez);
              const dB = Math.hypot(cand.bx - ex, cand.bz - ez);
              if (dA < 10.5) {
                const cux = (cand.bx - cand.ax) / cand.len;
                const cuz = (cand.bz - cand.az) / cand.len;
                const align = cux * ux + cuz * uz;
                if (align > -0.45) {
                  const turnBonus = preferTurn && align < 0.55 && align > -0.2 ? 0.65 + Math.random() * 0.4 : 0;
                  const score = align + turnBonus - dA * 0.04;
                  if (score > bestScore) {
                    bestScore = score;
                    bestNext = cand;
                    bestNextFwd = true;
                  }
                }
              } else if (dB < 10.5) {
                const cux = (cand.ax - cand.bx) / cand.len;
                const cuz = (cand.az - cand.bz) / cand.len;
                const align = cux * ux + cuz * uz;
                if (align > -0.45) {
                  const turnBonus = preferTurn && align < 0.55 && align > -0.2 ? 0.65 + Math.random() * 0.4 : 0;
                  const score = align + turnBonus - dB * 0.04;
                  if (score > bestScore) {
                    bestScore = score;
                    bestNext = cand;
                    bestNextFwd = false;
                  }
                }
              }
            }

            if (bestNext) {
              car.segAx = bestNext.ax;
              car.segAz = bestNext.az;
              car.segBx = bestNext.bx;
              car.segBz = bestNext.bz;
              car.forwardAlongSeg = bestNextFwd;
              car.segIsTunnel = Boolean(bestNext.isTunnel);
              if (car.dropState === 'pulling_over' || car.dropState === 'merging') {
                car.dropState = 'none';
                car.dropTimer = 0;
              }
            } else if (rawDistAlong >= sLen - 0.4) {
              // Genuine dead end: reverse onto the opposite lane
              car.forwardAlongSeg = !fwd;
              car.dropState = 'none';
              car.dropTimer = 0;
              car.dropOffset = 0;
            }
          }

          // Re-read current active segment after potential transition and steer cleanly along right lane
          activeSegInMetro = isCoordInMetro((car.segAx + car.segBx) * 0.5, (car.segAz + car.segBz) * 0.5);
          segMidInCity = activeSegInMetro || isUrbanOrResidentialArea(pos.x, pos.z);
          const cf = car.forwardAlongSeg ?? true;
          const csx = cf ? car.segAx : car.segBx;
          const csz = cf ? car.segAz : car.segBz;
          const cex = cf ? car.segBx : car.segAx;
          const cez = cf ? car.segBz : car.segAz;
          const cdx = cex - csx;
          const cdz = cez - csz;
          const cLen = Math.hypot(cdx, cdz) || 1;
          segLenVal = cLen;
          const cux = cdx / cLen;
          const cuz = cdz / cLen;
          const crx = -cuz;
          const crz = cux;
          const baseActiveLaneOff = isBicycle
            ? car.segIsTunnel
              ? 3.55
              : activeSegInMetro
              ? 3.35
              : 4.75
            : car.segIsTunnel
            ? 2.25
            : activeSegInMetro
            ? 2.15
            : 2.6;
          const avoidOff = car.avoidOffset ?? 0;
          const dropOff = car.dropOffset ?? 0;
          const totalLatOff = avoidOff + dropOff;
          const isDropActive = Boolean(car.dropState && car.dropState !== 'none');
          const minRoadLat = car.segIsTunnel ? -3.4 : activeSegInMetro ? -2.95 : -4.4;
          const maxRoadLat = car.segIsTunnel
            ? 3.6
            : isDropActive
            ? activeSegInMetro
              ? 4.55
              : 5.1
            : activeSegInMetro
            ? 3.15
            : 4.9;
          const activeLaneOff = THREE.MathUtils.clamp(baseActiveLaneOff + totalLatOff, minRoadLat, maxRoadLat);

          const rawProjDist = (pos.x - csx) * cux + (pos.z - csz) * cuz;
          const cProj = THREE.MathUtils.clamp(rawProjDist / cLen, 0, 1);
          segProj = cProj;
          const lateralSigned = (pos.x - csx) * crx + (pos.z - csz) * crz;
          const latErr = Math.abs(activeLaneOff - lateralSigned);
          const lookAheadDist = Math.max(4.5, (Math.abs(totalLatOff) > 0.3 ? 4.8 : 5.2) + latErr * 0.9);
          // Always place lookahead point strictly ahead along segment direction (never behind car!)
          const targetDistAlong = Math.max(0, rawProjDist) + lookAheadDist;
          const targetX = csx + cux * targetDistAlong + crx * activeLaneOff;
          const targetZ = csz + cuz * targetDistAlong + crz * activeLaneOff;
          car.roadYaw = Math.atan2(targetX - pos.x, targetZ - pos.z);

          // Hard lane corridor clamp only when NOT actively swerving or pulling over for drop-off
          if (Math.abs(totalLatOff) < 0.25) {
            const maxDrift = car.segIsTunnel ? 1.4 : activeSegInMetro ? 1.25 : 2.4;
            if (Math.abs(lateralSigned - activeLaneOff) > maxDrift && cProj > 0.05 && cProj < 0.95) {
              const clampedLat = THREE.MathUtils.clamp(lateralSigned, activeLaneOff - 1.1, activeLaneOff + 1.1);
              const snapX = csx + cdx * cProj + crx * clampedLat;
              const snapZ = csz + cdz * cProj + crz * clampedLat;
              if (this.isVehicleSpotClear(snapX, snapZ, 3.2, car.vehicle)) {
                pos.x = THREE.MathUtils.lerp(pos.x, snapX, Math.min(1, dt * 8));
                pos.z = THREE.MathUtils.lerp(pos.z, snapZ, Math.min(1, dt * 8));
              }
            }
          }
        }

        const targetYaw = car.roadYaw ?? car.vehicle.group.rotation.y;
        let diff = targetYaw - car.vehicle.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (car.dropState !== 'stopped') {
          const maxYawStep = (1.65 + 1.45 * Math.min(1, (car.lastSpeed ?? car.speed) / 10)) * dt;
          const yawDelta = THREE.MathUtils.clamp(diff * Math.min(1, dt * 6.5), -maxYawStep, maxYawStep);
          car.vehicle.group.rotation.y += yawDelta;
        } else {
          diff = 0;
        }

        const hdg = car.vehicle.group.rotation.y;
        const fwdX = Math.sin(hdg);
        const fwdZ = Math.cos(hdg);
        const rightVecX = -fwdZ;
        const rightVecZ = fwdX;

        // Random roadside passenger drop-off state machine (high alternating cadence in bustling Metropolis!)
        if (!car.dropState) {
          car.dropState = 'none';
          car.dropCooldown =
            car.isMetroRush || activeSegInMetro
              ? 1.4 + (car.vehicle.group.id % 7) * 0.85 + Math.random() * 2.5
              : 5 + (car.vehicle.group.id % 11) * 1.6 + Math.random() * 6;
        }
        if (car.dropState === 'none') {
          car.dropCooldown = Math.max(0, (car.dropCooldown ?? 0) - dt);
          const minProj = activeSegInMetro ? 0.16 : 0.22;
          const maxProj = activeSegInMetro ? 0.78 : 0.72;
          if (
            car.dropCooldown <= 0 &&
            canDropPassengerType(car.vehicle.type) &&
            distToPlayer < 125 &&
            !car.segIsTunnel &&
            car.segAx !== undefined &&
            segMidInCity &&
            segLenVal >= 16 &&
            segProj > minProj &&
            segProj < maxProj &&
            Math.abs(car.avoidOffset ?? 0) < 0.25 &&
            !isNearUndergroundStationEntrance(pos.x, pos.z, 24) &&
            getProceduralRoadAndLakeMask(pos.x, pos.z).bridgeHeight < 0.12
          ) {
            const dropChance = activeSegInMetro ? 0.78 : 0.35;
            if (Math.random() < dropChance) {
              const targetCurbOff = activeSegInMetro ? 1.95 : 2.15;
              const curbX = pos.x + rightVecX * targetCurbOff + fwdX * 4.2;
              const curbZ = pos.z + rightVecZ * targetCurbOff + fwdZ * 4.2;
              if (
                !isBlockedByAnyBusStop(curbX, curbZ) &&
                !isNearUndergroundStationEntrance(curbX, curbZ, 24) &&
                !this.checkCollision(curbX, curbZ, car.vehicle.halfWidth + 0.35) &&
                this.isVehicleSpotClear(curbX, curbZ, 3.8, car.vehicle)
              ) {
                car.dropState = 'pulling_over';
                car.dropTimer = activeSegInMetro ? 1.45 : 1.65;
              } else {
                car.dropCooldown = activeSegInMetro ? 1.6 + Math.random() * 2.0 : 3.5 + Math.random() * 4.0;
              }
            } else {
              car.dropCooldown = activeSegInMetro ? 1.8 + Math.random() * 2.2 : 3.5 + Math.random() * 4.5;
            }
          }
        }

        // Only yield/swerve for player if player is actually in front inside our lane (never freeze for opposite-lane player!)
        let speedFactor = 1;
        let playerBlockingAhead = false;
        let playerDodgeDir = -1;
        const pdx = this.playerPos.x - pos.x;
        const pdz = this.playerPos.z - pos.z;
        const pAhead = pdx * fwdX + pdz * fwdZ;
        const pSignedRight = -pdx * fwdZ + pdz * fwdX;
        const pSide = Math.abs(pSignedRight);
        if (!this.activeVehicle && car.vehicle.hasNpcRider && distToPlayer < 8.5 && pAhead > -1 && pSide < 3.4) {
          // Rider gently slows down when player on foot walks right beside them to bonceng
          speedFactor = distToPlayer < 4.5 ? 0 : 0.35;
        } else if (!this.activeVehicle && pAhead > 0 && pAhead < 9.5 && pSide < 2.2) {
          playerBlockingAhead = true;
          playerDodgeDir = pSignedRight >= 0 ? -1 : 1;
          speedFactor = 0.72;
        }

        if (car.dropState === 'pulling_over') {
          const targetCurbOff = activeSegInMetro ? 1.95 : 2.15;
          const pullDur = activeSegInMetro ? 1.45 : 1.65;
          car.dropOffset = THREE.MathUtils.damp(car.dropOffset ?? 0, targetCurbOff, 4.5, dt);
          car.dropTimer = (car.dropTimer ?? 0) - dt;
          speedFactor = Math.min(speedFactor, Math.max(0.22, ((car.dropTimer ?? 0) / pullDur) * 0.65));
          if (car.dropTimer <= 0 || segProj > 0.86) {
            car.dropState = 'stopped';
            car.dropTimer = activeSegInMetro ? 2.0 + Math.random() * 1.6 : 2.4 + Math.random() * 1.5;
            spawnDropoffPassenger(pos.x, pos.z, rightVecX, rightVecZ, fwdX, fwdZ);
          }
        } else if (car.dropState === 'stopped') {
          speedFactor = 0;
          car.dropTimer = (car.dropTimer ?? 0) - dt;
          if (car.dropTimer <= 0) {
            car.dropState = 'merging';
            car.dropTimer = 1.35;
          }
        } else if (car.dropState === 'merging') {
          car.dropOffset = THREE.MathUtils.damp(car.dropOffset ?? 0, 0, 3.8, dt);
          car.dropTimer = (car.dropTimer ?? 0) - dt;
          speedFactor = Math.min(speedFactor, 0.78);
          if (car.dropTimer <= 0) {
            car.dropState = 'none';
            car.dropOffset = 0;
            car.dropCooldown = activeSegInMetro ? 3.2 + Math.random() * 4.5 : 12 + Math.random() * 14;
          }
        } else if ((car.dropOffset ?? 0) !== 0) {
          car.dropOffset = THREE.MathUtils.damp(car.dropOffset ?? 0, 0, 4.0, dt);
          if (Math.abs(car.dropOffset) < 0.05) car.dropOffset = 0;
        }

        const stepDist = car.speed * speedFactor * dt;
        const nextX = pos.x + fwdX * stepDist;
        const nextZ = pos.z + fwdZ * stepDist;
        const clear = checkPathClearance(car.vehicle, pos.x, pos.z, fwdX, fwdZ, nextX, nextZ, hdg);

        const wantsAvoid = car.dropState !== 'stopped' && (clear.needAvoid || playerBlockingAhead);
        if (wantsAvoid) {
          const prefDir = clear.needAvoid ? clear.preferredDodgeDir : playerDodgeDir;
          if (!car.avoidDir || (clear.isHeadOnYield && car.avoidDir !== prefDir)) {
            const candidateDir = prefDir || -1;
            const probeShift = candidateDir * (car.segIsTunnel ? 2.4 : activeSegInMetro ? 2.2 : 3.2);
            car.avoidDir = isSideLaneFree(car.vehicle, pos.x, pos.z, fwdX, fwdZ, probeShift)
              ? candidateDir
              : -candidateDir;
          }
          const dodgeMag = car.segIsTunnel ? 2.85 : activeSegInMetro ? 2.1 : 3.6;
          car.avoidOffset = THREE.MathUtils.damp(car.avoidOffset ?? 0, car.avoidDir * dodgeMag, 5.2, dt);
        } else {
          car.avoidOffset = THREE.MathUtils.damp(car.avoidOffset ?? 0, 0, 2.2, dt);
          if (Math.abs(car.avoidOffset) < 0.15) {
            car.avoidDir = 0;
          }
        }

        let finalSpeed =
          car.dropState === 'stopped' || clear.stop ? 0 : car.speed * Math.min(speedFactor, clear.factor);

        // Zero mid-road stalls: if blocked by a stopped obstacle, smoothly slide laterally around it!
        if (
          car.dropState !== 'stopped' &&
          finalSpeed < 0.8 &&
          !(!this.activeVehicle && car.vehicle.hasNpcRider && distToPlayer < 4.5)
        ) {
          car.stuckTimer = (car.stuckTimer ?? 0) + dt;
          const sidestepDir = car.avoidDir || clear.preferredDodgeDir || -1;
          const latStep = sidestepDir * 3.8 * dt;
          const sx = pos.x + rightVecX * latStep;
          const sz = pos.z + rightVecZ * latStep;
          if (!this.checkCollision(sx, sz, car.vehicle.halfWidth + 0.15)) {
            pos.x = sx;
            pos.z = sz;
          } else if (car.stuckTimer > 0.7) {
            car.avoidDir = -sidestepDir;
          }
          if (car.stuckTimer > 0.45) {
            finalSpeed = car.speed * 0.58;
          }
        } else {
          car.stuckTimer = Math.max(0, (car.stuckTimer ?? 0) - dt * 2);
        }

        const prevOuterSpeed = car.lastSpeed ?? finalSpeed;
        car.lastSpeed = finalSpeed;
        pos.x += fwdX * finalSpeed * dt;
        pos.z += fwdZ * finalSpeed * dt;

        const outerSlope = this.computeRoadSlopeAlignment(
          pos.x,
          pos.z,
          pos.y,
          car.vehicle.group.rotation.y,
          car.vehicle.halfLength,
          car.vehicle.halfWidth
        );
        pos.y = outerSlope.supportY;
        car.vehicle.group.rotation.x = THREE.MathUtils.damp(car.vehicle.group.rotation.x, outerSlope.pitch, 14, dt);
        car.vehicle.group.rotation.z = THREE.MathUtils.damp(car.vehicle.group.rotation.z, outerSlope.roll, 12, dt);
        for (let wi = 0; wi < car.vehicle.wheels.length; wi++) {
          car.vehicle.wheels[wi].rotation.x += finalSpeed * dt * 2.0;
        }

        const outerNight = this.hudState.timeOfDay < 6.2 || this.hudState.timeOfDay > 18.2;
        const outerBlink = Math.floor(this.elapsedTime * 3.4 + car.vehicle.group.id * 0.37) % 2 === 0;
        const outerBraking =
          car.dropState === 'pulling_over' ||
          car.dropState === 'stopped' ||
          clear.stop ||
          clear.factor < 0.65 ||
          finalSpeed < prevOuterSpeed - 0.5;
        const outerStopped = car.dropState === 'stopped' || finalSpeed < 1.1;
        let outerTurnDir: -1 | 0 | 1 = 0;
        if (car.dropState === 'pulling_over' || car.dropState === 'stopped') {
          outerTurnDir = -1;
        } else if (car.dropState === 'merging') {
          outerTurnDir = 1;
        } else if (Math.abs(diff) > 0.13) {
          outerTurnDir = diff > 0 ? 1 : -1;
        } else if (Math.abs(car.avoidOffset ?? 0) > 0.4) {
          outerTurnDir = (car.avoidOffset ?? 0) > 0 ? -1 : 1;
        }
        this.updateVehicleLighting(car.vehicle, outerNight, outerBraking, outerStopped, outerTurnDir, outerBlink, false);
        continue;
      }

      // Core City Closed-Loop Circuit Following (chunk-gated — skipped completely when outside active chunks!)
      const coreInChunk =
        cm.isCoordInActiveChunk(pos.x, pos.z, 0) && (!this.isMobileDevice || distToPlayer <= 120);
      car.vehicle.group.visible = coreInChunk;
      if (!coreInChunk) continue;

      const waypoints = car.loopWaypoints;
      if (waypoints && waypoints.length >= 2) {
        let wpIdx = car.loopIdx ?? 0;
        let wp = waypoints[wpIdx];
        let prevWp = waypoints[(wpIdx - 1 + waypoints.length) % waypoints.length];
        let toX = wp[0] - pos.x;
        let toZ = wp[1] - pos.z;
        let distToWp = Math.hypot(toX, toZ);

        let segDx = wp[0] - prevWp[0];
        let segDz = wp[1] - prevWp[1];
        let segLen = Math.hypot(segDx, segDz) || 1;
        let sux = segDx / segLen;
        let suz = segDz / segLen;
        const alongLeg = (pos.x - prevWp[0]) * sux + (pos.z - prevWp[1]) * suz;
        const passedWp = alongLeg >= segLen - 2.6 && distToWp < 12.0;

        if ((distToWp < 4.5 || passedWp) && car.dropState !== 'stopped') {
          wpIdx = (wpIdx + 1) % waypoints.length;
          car.loopIdx = wpIdx;
          wp = waypoints[wpIdx];
          prevWp = waypoints[(wpIdx - 1 + waypoints.length) % waypoints.length];
          toX = wp[0] - pos.x;
          toZ = wp[1] - pos.z;
          distToWp = Math.hypot(toX, toZ) || 1;
          segDx = wp[0] - prevWp[0];
          segDz = wp[1] - prevWp[1];
          segLen = Math.hypot(segDx, segDz) || 1;
          sux = segDx / segLen;
          suz = segDz / segLen;
          if (car.dropState === 'pulling_over' || car.dropState === 'merging') {
            car.dropState = 'none';
            car.dropTimer = 0;
          }
        }

        const segRightX = -suz;
        const segRightZ = sux;
        const coreAvoid = THREE.MathUtils.clamp((car.avoidOffset ?? 0) + (car.dropOffset ?? 0), -3.2, 2.5);
        const rawAlong = (pos.x - prevWp[0]) * sux + (pos.z - prevWp[1]) * suz;
        const aimDist = Math.min(segLen + 3.5, Math.max(0, rawAlong) + 6.5);
        const aimX = prevWp[0] + sux * aimDist + segRightX * coreAvoid;
        const aimZ = prevWp[1] + suz * aimDist + segRightZ * coreAvoid;
        const desiredYaw = Math.atan2(aimX - pos.x, aimZ - pos.z);
        let diff = desiredYaw - car.vehicle.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (car.dropState !== 'stopped') {
          const maxYawStep = (1.65 + 1.45 * Math.min(1, (car.lastSpeed ?? car.speed) / 10)) * dt;
          const yawDelta = THREE.MathUtils.clamp(diff * Math.min(1, dt * 6.8), -maxYawStep, maxYawStep);
          car.vehicle.group.rotation.y += yawDelta;
        } else {
          diff = 0;
        }

        const hdg = car.vehicle.group.rotation.y;
        const fwdX = Math.sin(hdg);
        const fwdZ = Math.cos(hdg);
        const rightVecX = -fwdZ;
        const rightVecZ = fwdX;
        const headingNS = Math.abs(fwdZ) >= Math.abs(fwdX);
        const nsDir = fwdZ >= 0 ? 1 : -1;
        const ewDir = fwdX >= 0 ? 1 : -1;

        let mustObeySignal = false;
        if (mainTL) {
          if (headingNS && Math.abs(pos.x) < 16 && (mainTL.phase === 'EW_GREEN' || mainTL.phase === 'EW_YELLOW')) {
            const stopZ = nsDir === 1 ? -11 : 11;
            if (Math.abs(pos.z - stopZ) < 3.5) mustObeySignal = true;
          } else if (!headingNS && Math.abs(pos.z) < 16 && (mainTL.phase === 'NS_GREEN' || mainTL.phase === 'NS_YELLOW')) {
            const stopX = ewDir === 1 ? -11 : 11;
            if (Math.abs(pos.x - stopX) < 3.5) mustObeySignal = true;
          }
        }

        if (this.world.railway.isGateClosed && headingNS && Math.abs(pos.x) < 55 && Math.abs(pos.x) > 8.5) {
          const stopRailZ = nsDir === 1 ? -78 : -62;
          if (Math.abs(pos.z - stopRailZ) < 4.5) mustObeySignal = true;
        }

        // Core City random curbside passenger drop-off (pulls right onto shoulder, drops pedestrian, merges back!)
        if (!car.dropState) {
          car.dropState = 'none';
          car.dropCooldown = 6 + (car.vehicle.group.id % 9) * 1.8 + Math.random() * 5;
        }
        if (car.dropState === 'none') {
          car.dropCooldown = Math.max(0, (car.dropCooldown ?? 0) - dt);
          if (
            car.dropCooldown <= 0 &&
            canDropPassengerType(car.vehicle.type) &&
            !mustObeySignal &&
            distToPlayer < 120 &&
            segLen >= 34 &&
            distToWp > 14 &&
            distToWp < segLen - 14 &&
            pos.z <= 104 &&
            Math.abs(car.avoidOffset ?? 0) < 0.25 &&
            !isNearUndergroundStationEntrance(pos.x, pos.z, 24)
          ) {
            if (Math.random() < 0.36) {
              const curbX = pos.x + rightVecX * 1.75 + fwdX * 4.0;
              const curbZ = pos.z + rightVecZ * 1.75 + fwdZ * 4.0;
              if (
                !isBlockedByAnyBusStop(curbX, curbZ) &&
                !isNearUndergroundStationEntrance(curbX, curbZ, 24) &&
                !this.checkCollision(curbX, curbZ, car.vehicle.halfWidth + 0.35) &&
                this.isVehicleSpotClear(curbX, curbZ, 3.6, car.vehicle)
              ) {
                car.dropState = 'pulling_over';
                car.dropTimer = 1.6;
              } else {
                car.dropCooldown = 3.5 + Math.random() * 4.0;
              }
            } else {
              car.dropCooldown = 3.5 + Math.random() * 4.5;
            }
          }
        }

        let speedFactor = Math.abs(diff) > 0.35 ? 0.68 : 1;
        let playerBlockingAhead = false;
        let playerDodgeDir = -1;
        const pdx = this.playerPos.x - pos.x;
        const pdz = this.playerPos.z - pos.z;
        const pAhead = pdx * fwdX + pdz * fwdZ;
        const pSignedRight = -pdx * fwdZ + pdz * fwdX;
        const pSide = Math.abs(pSignedRight);
        const boncengStop = !this.activeVehicle && car.vehicle.hasNpcRider && distToPlayer < 4.8 && pAhead > -1 && pSide < 3.2;
        if (boncengStop) {
          speedFactor = 0;
        } else if (!this.activeVehicle && car.vehicle.hasNpcRider && distToPlayer < 8.2 && pAhead > -1 && pSide < 3.2) {
          speedFactor = Math.min(speedFactor, 0.35);
        } else if (!this.activeVehicle && pAhead > 0 && pAhead < 9.0 && pSide < 2.1) {
          playerBlockingAhead = true;
          playerDodgeDir = pSignedRight >= 0 ? -1 : 1;
          speedFactor = Math.min(speedFactor, 0.72);
        }

        if (car.dropState === 'pulling_over') {
          car.dropOffset = THREE.MathUtils.damp(car.dropOffset ?? 0, 1.75, 4.2, dt);
          car.dropTimer = (car.dropTimer ?? 0) - dt;
          speedFactor = Math.min(speedFactor, Math.max(0.22, ((car.dropTimer ?? 0) / 1.6) * 0.65));
          if (car.dropTimer <= 0 || distToWp < 8) {
            car.dropState = 'stopped';
            car.dropTimer = 2.4 + Math.random() * 1.4;
            spawnDropoffPassenger(pos.x, pos.z, rightVecX, rightVecZ, fwdX, fwdZ);
          }
        } else if (car.dropState === 'stopped') {
          speedFactor = 0;
          car.dropTimer = (car.dropTimer ?? 0) - dt;
          if (car.dropTimer <= 0) {
            car.dropState = 'merging';
            car.dropTimer = 1.35;
          }
        } else if (car.dropState === 'merging') {
          car.dropOffset = THREE.MathUtils.damp(car.dropOffset ?? 0, 0, 3.6, dt);
          car.dropTimer = (car.dropTimer ?? 0) - dt;
          speedFactor = Math.min(speedFactor, 0.75);
          if (car.dropTimer <= 0) {
            car.dropState = 'none';
            car.dropOffset = 0;
            car.dropCooldown = 12 + Math.random() * 14;
          }
        } else if ((car.dropOffset ?? 0) !== 0) {
          car.dropOffset = THREE.MathUtils.damp(car.dropOffset ?? 0, 0, 4.0, dt);
          if (Math.abs(car.dropOffset) < 0.05) car.dropOffset = 0;
        }

        const candidateSpeed = mustObeySignal ? 0 : car.speed * speedFactor;
        const nextX = pos.x + fwdX * candidateSpeed * dt;
        const nextZ = pos.z + fwdZ * candidateSpeed * dt;
        const clear = checkPathClearance(car.vehicle, pos.x, pos.z, fwdX, fwdZ, nextX, nextZ, hdg);

        if (car.dropState !== 'stopped' && !mustObeySignal && (clear.needAvoid || playerBlockingAhead)) {
          const prefDir = clear.needAvoid ? clear.preferredDodgeDir : playerDodgeDir;
          if (!car.avoidDir || (clear.isHeadOnYield && car.avoidDir !== prefDir)) {
            const candidateDir = prefDir || -1;
            car.avoidDir = isSideLaneFree(car.vehicle, pos.x, pos.z, fwdX, fwdZ, candidateDir * 2.8)
              ? candidateDir
              : -candidateDir;
          }
          car.avoidOffset = THREE.MathUtils.damp(car.avoidOffset ?? 0, car.avoidDir * 2.9, 5.2, dt);
        } else {
          car.avoidOffset = THREE.MathUtils.damp(car.avoidOffset ?? 0, 0, 2.4, dt);
          if (Math.abs(car.avoidOffset) < 0.15) {
            car.avoidDir = 0;
          }
        }

        let currentSpeed =
          car.dropState === 'stopped' || mustObeySignal || boncengStop || clear.stop
            ? 0
            : car.speed * Math.min(speedFactor, clear.factor);

        // Never stall in the middle of a Core City street behind a stopped vehicle — swerve cleanly around!
        if (car.dropState !== 'stopped' && !mustObeySignal && !boncengStop && currentSpeed < 0.8) {
          car.stuckTimer = (car.stuckTimer ?? 0) + dt;
          const sidestepDir = car.avoidDir || clear.preferredDodgeDir || -1;
          const latStep = sidestepDir * 3.6 * dt;
          const sx = pos.x + rightVecX * latStep;
          const sz = pos.z + rightVecZ * latStep;
          if (!this.checkCollision(sx, sz, car.vehicle.halfWidth + 0.2)) {
            pos.x = sx;
            pos.z = sz;
          } else if (car.stuckTimer > 0.7) {
            car.avoidDir = -sidestepDir;
          }
          if (car.stuckTimer > 0.45) {
            currentSpeed = car.speed * 0.58;
          }
        } else {
          car.stuckTimer = Math.max(0, (car.stuckTimer ?? 0) - dt * 2);
        }

        const prevCoreSpeed = car.lastSpeed ?? currentSpeed;
        car.lastSpeed = currentSpeed;
        pos.x += fwdX * currentSpeed * dt;
        pos.z += fwdZ * currentSpeed * dt;

        const coreSlope = this.computeRoadSlopeAlignment(
          pos.x,
          pos.z,
          pos.y,
          car.vehicle.group.rotation.y,
          car.vehicle.halfLength,
          car.vehicle.halfWidth
        );
        pos.y = coreSlope.supportY;
        car.vehicle.group.rotation.x = THREE.MathUtils.damp(car.vehicle.group.rotation.x, coreSlope.pitch, 14, dt);
        car.vehicle.group.rotation.z = THREE.MathUtils.damp(car.vehicle.group.rotation.z, coreSlope.roll, 12, dt);
        for (let wi = 0; wi < car.vehicle.wheels.length; wi++) {
          car.vehicle.wheels[wi].rotation.x += currentSpeed * dt * 2.0;
        }

        // Headlights at night, red brake lights when braking/stopped, and blinking amber turn signals BEFORE & DURING turns!
        const coreNight = this.hudState.timeOfDay < 6.2 || this.hudState.timeOfDay > 18.2;
        const coreBlink = Math.floor(this.elapsedTime * 3.4 + car.vehicle.group.id * 0.43) % 2 === 0;
        const coreBraking =
          car.dropState === 'pulling_over' ||
          car.dropState === 'stopped' ||
          mustObeySignal ||
          boncengStop ||
          clear.stop ||
          clear.factor < 0.65 ||
          currentSpeed < prevCoreSpeed - 0.5;
        const coreStopped = car.dropState === 'stopped' || currentSpeed < 1.1;

        let coreTurnDir: -1 | 0 | 1 = 0;
        if (car.dropState === 'pulling_over' || car.dropState === 'stopped') {
          coreTurnDir = -1;
        } else if (car.dropState === 'merging') {
          coreTurnDir = 1;
        } else if (Math.abs(diff) > 0.14) {
          coreTurnDir = diff > 0 ? 1 : -1;
        } else if (distToWp < 20) {
          const nextWp = waypoints[(wpIdx + 1) % waypoints.length];
          const ndx = nextWp[0] - wp[0];
          const ndz = nextWp[1] - wp[1];
          const nLen = Math.hypot(ndx, ndz) || 1;
          const cross = (segDz / segLen) * (ndx / nLen) - (segDx / segLen) * (ndz / nLen);
          if (Math.abs(cross) > 0.35) {
            coreTurnDir = cross > 0 ? 1 : -1;
          }
        } else if (Math.abs(car.avoidOffset ?? 0) > 0.4) {
          coreTurnDir = (car.avoidOffset ?? 0) > 0 ? -1 : 1;
        }
        this.updateVehicleLighting(car.vehicle, coreNight, coreBraking, coreStopped, coreTurnDir, coreBlink, false);
      }
    }

    // 3b. Animate Disembarking Drop-Off Passengers walking to the nearest building doorway and entering its elevator
    for (let i = this.dropoffPassengers.length - 1; i >= 0; i--) {
      const p = this.dropoffPassengers[i];
      p.age += dt;
      if (p.age >= p.maxAge || !cm.isCoordInActiveChunk(p.x, p.z, 0)) {
        this.adventureRoot.remove(p.rig.root);
        disposeCharacterRig(p.rig);
        this.dropoffPassengers.splice(i, 1);
        continue;
      }

      const hasLiftTarget =
        p.targetDoorX !== undefined &&
        p.targetDoorZ !== undefined &&
        p.targetLiftX !== undefined &&
        p.targetLiftZ !== undefined;

      if (p.phase === 'entering') {
        p.enterTimer += dt;
        const tEnter = Math.min(1, p.enterTimer / 0.55);
        const s = Math.max(0.05, 1 - tEnter * 0.92);
        p.rig.root.scale.set(s, s, s);
        if (hasLiftTarget) {
          p.x = THREE.MathUtils.lerp(p.x, p.targetLiftX!, Math.min(1, dt * 4));
          p.z = THREE.MathUtils.lerp(p.z, p.targetLiftZ!, Math.min(1, dt * 4));
        }
        p.y = this.world.getGroundHeight(p.x, p.z, p.y + 0.6);
        p.rig.root.position.set(p.x, p.y, p.z);
        if (p.enterTimer >= 0.55) {
          this.adventureRoot.remove(p.rig.root);
          disposeCharacterRig(p.rig);
          this.dropoffPassengers.splice(i, 1);
        }
        continue;
      }

      let stepX = p.sidewalkDirX;
      let stepZ = p.sidewalkDirZ;
      let ignoreWalls = false;

      if (p.phase === 'to_sidewalk') {
        stepX = p.dirX;
        stepZ = p.dirZ;
        if (p.age >= 0.85) {
          if (hasLiftTarget) {
            p.phase = 'to_door';
          } else {
            stepX = p.sidewalkDirX;
            stepZ = p.sidewalkDirZ;
          }
        }
      } else if (p.phase === 'to_door' && hasLiftTarget) {
        const dx = p.targetDoorX! - p.x;
        const dz = p.targetDoorZ! - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= 1.35) {
          p.phase = 'to_lift';
          p.stuckTimer = 0;
        } else {
          stepX = dx / dist;
          stepZ = dz / dist;
        }
      } else if (p.phase === 'to_lift' && hasLiftTarget) {
        ignoreWalls = true;
        const dx = p.targetLiftX! - p.x;
        const dz = p.targetLiftZ! - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= 0.85) {
          p.phase = 'entering';
          p.enterTimer = 0;
          continue;
        }
        stepX = dx / dist;
        stepZ = dz / dist;
      }

      if (ignoreWalls) {
        p.x += stepX * p.speed * dt;
        p.z += stepZ * p.speed * dt;
      } else {
        const nx = p.x + stepX * p.speed * dt;
        const nz = p.z + stepZ * p.speed * dt;
        if (!this.checkCollision(nx, nz, 0.3)) {
          p.x = nx;
          p.z = nz;
          p.stuckTimer = Math.max(0, p.stuckTimer - dt);
        } else if (p.phase === 'to_door') {
          // Gently steer around parked cars or building corners toward the open doorway
          let moved = false;
          for (const ang of [0.8, -0.8, 1.48, -1.48]) {
            const c = Math.cos(ang);
            const s = Math.sin(ang);
            const rx = stepX * c - stepZ * s;
            const rz = stepX * s + stepZ * c;
            const ax = p.x + rx * p.speed * dt;
            const az = p.z + rz * p.speed * dt;
            if (!this.checkCollision(ax, az, 0.28)) {
              p.x = ax;
              p.z = az;
              stepX = rx;
              stepZ = rz;
              moved = true;
              break;
            }
          }
          if (!moved) {
            p.stuckTimer += dt;
            if (p.stuckTimer > 1.8) {
              // Fall back cleanly inside doorway if wedged between props
              p.x = nx;
              p.z = nz;
            }
          }
        } else {
          p.sidewalkDirX = -p.sidewalkDirX;
          p.sidewalkDirZ = -p.sidewalkDirZ;
        }
      }

      p.y = this.world.getGroundHeight(p.x, p.z, p.y + 0.6);
      p.rig.root.position.set(p.x, p.y, p.z);
      p.rig.root.rotation.y = Math.atan2(stepX, stepZ);
      p.walkPhase += dt * 7;
      const sw = Math.sin(p.walkPhase) * 0.45;
      p.rig.leftLegPivot.rotation.x = sw;
      p.rig.rightLegPivot.rotation.x = -sw;
      p.rig.leftArmPivot.rotation.x = -sw * 0.7;
      p.rig.rightArmPivot.rotation.x = sw * 0.7;
    }

    // 4. Flash Emergency Vehicle Roof Beacons (visual only, no intrusive ambient siren chirps)
    const beaconPhase = Math.floor(this.elapsedTime * 8.0) % 2;
    for (let i = 0; i < this.npcCars.length; i++) {
      const ev = this.npcCars[i].vehicle;
      if (!ev.emergencyLights || ev.emergencyLights.length === 0 || !ev.group.visible) continue;
      for (let li = 0; li < ev.emergencyLights.length; li++) {
        ev.emergencyLights[li].emissiveIntensity = li % 2 === beaconPhase ? 2.8 : 0.15;
      }
    }
  }

  private updateWildlifeAndRides(dt: number, elapsed: number) {
    // 1. Animate ALL Active Taman Wahana Rekreasi Rides (Core City + every procedural outer city!)
    const parks = this.world.getAllActiveAmusementParks();
    const parkAnimRange = this.isMobileDevice ? 135 : 195;
    for (let p = 0; p < parks.length; p++) {
      const ap = parks[p];
      if (Math.hypot(ap.worldOrigin.x - this.playerPos.x, ap.worldOrigin.z - this.playerPos.z) > parkAnimRange) {
        continue;
      }
      ap.ferrisWheelHub.rotation.z += dt * 0.24;
      const hubAngle = ap.ferrisWheelHub.rotation.z;
      for (let i = 0; i < ap.ferrisCabins.length; i++) {
        ap.ferrisCabins[i].rotation.z = -hubAngle;
      }

      // Spin carousel clockwise so horses gallop head-first in the forward direction!
      ap.carouselDeck.rotation.y -= dt * 0.72;
      for (let i = 0; i < ap.carouselHorses.length; i++) {
        const h = ap.carouselHorses[i];
        h.group.position.y = h.baseY + Math.sin(elapsed * 3.2 + h.phase) * 0.26;
      }

      if (ap.swingPivots.length >= 2) {
        ap.swingPivots[0].rotation.x = Math.sin(elapsed * 2.1) * 0.54;
        ap.swingPivots[1].rotation.x = Math.sin(elapsed * 2.1 + 1.45) * 0.48;
      }
      ap.pirateShipPivot.rotation.z = Math.sin(elapsed * 1.55) * 0.62;
    }

    if (this.slideCooldown > 0) {
      this.slideCooldown = Math.max(0, this.slideCooldown - dt);
    }

    // Auto-start Giant Spiral Slide if player walks directly into the chute mouth atop the slide tower
    if (
      !this.activeParkRide &&
      !this.inFerrisWheel &&
      !this.activeVehicle &&
      !this.inTrain &&
      !this.inCableCar &&
      this.slideCooldown <= 0
    ) {
      for (let p = 0; p < parks.length; p++) {
        const top = parks[p].slideTopWorld;
        if (
          Math.abs(this.playerPos.y - top.y) < 1.15 &&
          Math.hypot(this.playerPos.x - top.x, this.playerPos.z - top.z) < 1.55
        ) {
          this.startGiantSlide(top.x, top.z);
          break;
        }
      }
    }

    if (this.inFerrisWheel || this.activeParkRide) {
      const ridePark = this.activeFerrisPark ?? this.world.amusementPark;
      if (this.activeParkRide === 'ferris_wheel' || this.inFerrisWheel) {
        const hubAngle = ridePark.ferrisWheelHub.rotation.z;
        const wx = ridePark.ferrisCenterWorld.x + Math.cos(hubAngle) * ridePark.ferrisRadius;
        const wy = ridePark.ferrisCenterWorld.y + Math.sin(hubAngle) * ridePark.ferrisRadius - 1.95;
        const wz = ridePark.ferrisCenterWorld.z;
        this.playerPos.set(wx, wy, wz);
      } else if (this.activeParkRide === 'giant_slide' && this.slideCurve) {
        this.slideSpeed = Math.min(0.24, this.slideSpeed + dt * 0.115);
        this.slideProgress = Math.min(1.0, this.slideProgress + this.slideSpeed * dt);
        this.slideCurve.getPoint(this.slideProgress, _slidePos);
        this.slideCurve.getTangent(this.slideProgress, _slideTan).normalize();

        const yaw = Math.atan2(_slideTan.x, _slideTan.z);
        const horizLen = Math.hypot(_slideTan.x, _slideTan.z);
        const slopePitch = Math.atan2(-_slideTan.y, horizLen);
        _slideRight.crossVectors(_slideTan, _slideWorldUp);
        if (_slideRight.lengthSq() < 1e-4) _slideRight.set(1, 0, 0);
        _slideRight.normalize();
        _slideUp.crossVectors(_slideRight, _slideTan).normalize();

        this.playerYaw = yaw;
        this.playerPos.copy(_slidePos);
        this.playerRig.root.position.set(
          _slidePos.x + _slideUp.x * this.slideSeatOffsetY,
          _slidePos.y + _slideUp.y * this.slideSeatOffsetY,
          _slidePos.z + _slideUp.z * this.slideSeatOffsetY
        );
        // Align character's seated hips/butt flush onto the sloped slide trough + subtle curve bank
        this.playerRig.root.rotation.order = 'YXZ';
        this.playerRig.root.rotation.set(slopePitch, yaw, Math.sin(this.slideProgress * Math.PI * 5.0) * 0.14);

        if (!this.hideCharacter) {
          let diff = yaw - this.camYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.camYaw += diff * Math.min(1, dt * 3.8);
          this.camPitch = THREE.MathUtils.damp(this.camPitch, 0.28, 4.0, dt);
        }

        if (this.slideProgress >= 1.0) {
          this.exitParkRide(true);
        }
      } else if (this.activeParkRide === 'halfpipe' && this.halfPipeBoard) {
        const hp = this.world.halfPipeDef;
        const maxS = hp.flatHalfLen + hp.curveRadius;
        const board = this.halfPipeBoard;

        // Lateral carving along Z width of the Half-Pipe with A/D
        if (Math.abs(this.effectiveRight) > 0.05) {
          this.halfPipeZOffset = THREE.MathUtils.clamp(
            this.halfPipeZOffset + this.effectiveRight * dt * 2.8,
            -hp.halfWidthZ + 0.9,
            hp.halfWidthZ - 0.9
          );
        }

        if (this.halfPipeAirY > 0 || this.halfPipeAirVel > 0) {
          // Airborne above the coping lip!
          this.halfPipeAirVel -= 14.5 * dt;
          this.halfPipeAirY += this.halfPipeAirVel * dt;
          if (this.effectiveJump || Math.abs(this.effectiveRight) > 0.15) {
            this.halfPipeSpin += dt * 7.5;
          } else {
            this.halfPipeSpin = THREE.MathUtils.damp(this.halfPipeSpin, 0, 5.5, dt);
          }
          if (this.halfPipeAirY <= 0) {
            // Land smoothly back into the transition wall and plunge down!
            this.halfPipeAirY = 0;
            this.halfPipeAirVel = 0;
            this.halfPipeSpin = 0;
            const reboundSpeed = Math.max(8.8, Math.min(13.8, Math.abs(this.halfPipeVel) * 0.96 + 1.2));
            this.halfPipeVel = this.halfPipeS >= 0 ? -reboundSpeed : reboundSpeed;
          }
        } else {
          // Rolling back-and-forth along the curved Letter-U Half-Pipe
          const sample = evaluateHalfPipeProfileLocal(this.halfPipeS, hp);
          const gravityAccel = -16.8 * Math.sin(sample.slopeAngle);
          const dirSign = this.halfPipeVel >= 0 ? 1 : -1;
          const pumpBoost = this.effectiveForward > 0.1 ? 5.2 : 1.55;
          const pumpAccel = dirSign * pumpBoost;
          this.halfPipeVel = THREE.MathUtils.clamp(this.halfPipeVel + (gravityAccel + pumpAccel) * dt, -14.8, 14.8);
          const cosA = Math.max(0.24, Math.cos(sample.slopeAngle));
          this.halfPipeS += this.halfPipeVel * cosA * dt;

          // Launch vertically above the chrome coping lip when cresting with speed!
          if (this.halfPipeS >= maxS) {
            this.halfPipeS = maxS;
            if (this.halfPipeVel > 2.2) {
              this.halfPipeAirVel = Math.min(8.4, Math.max(3.8, this.halfPipeVel * 0.68));
              this.halfPipeAirY = 0.04;
              soundSystem.playJump();
            } else {
              this.halfPipeVel = -Math.max(7.2, Math.abs(this.halfPipeVel) + 2.0);
            }
          } else if (this.halfPipeS <= -maxS) {
            this.halfPipeS = -maxS;
            if (this.halfPipeVel < -2.2) {
              this.halfPipeAirVel = Math.min(8.4, Math.max(3.8, -this.halfPipeVel * 0.68));
              this.halfPipeAirY = 0.04;
              soundSystem.playJump();
            } else {
              this.halfPipeVel = Math.max(7.2, Math.abs(this.halfPipeVel) + 2.0);
            }
          }
        }

        const sampleNow = evaluateHalfPipeProfileLocal(this.halfPipeS, hp);
        const movingPosX = this.halfPipeAirY > 0 ? this.halfPipeS < 0 : this.halfPipeVel >= 0;
        const baseYaw = movingPosX ? Math.PI * 0.5 : -Math.PI * 0.5;
        const pitchOnWall = this.halfPipeAirY > 0 ? 0 : movingPosX ? -sampleNow.slopeAngle : sampleNow.slopeAngle;

        const wx = hp.centerX + this.halfPipeS;
        const wy = hp.baseY + sampleNow.y + 0.03 + this.halfPipeAirY;
        const wz = hp.centerZ + this.halfPipeZOffset;

        board.group.position.set(wx, wy, wz);
        board.group.rotation.set(0, baseYaw + this.halfPipeSpin, 0);
        board.bodyGroup.rotation.set(pitchOnWall, 0, this.halfPipeAirY > 0 ? Math.sin(this.halfPipeSpin) * 0.25 : 0);
        board.wheels.forEach((w) => {
          w.rotation.x += Math.abs(this.halfPipeVel) * dt * 8.2;
        });

        // Subtle skater crouch when pumping through bottom trough vs airy tuck at peak
        const crouch = this.halfPipeAirY > 0.2 ? 0.42 : Math.abs(sampleNow.slopeAngle) < 0.25 ? 0.28 : 0.12;
        this.playerRig.leftLegPivot.rotation.set(-0.22 - crouch, 0, -0.18);
        this.playerRig.rightLegPivot.rotation.set(-0.22 - crouch, 0, 0.18);
        this.playerRig.leftKneePivot.rotation.set(0.38 + crouch * 1.15, 0, 0);
        this.playerRig.rightKneePivot.rotation.set(0.38 + crouch * 1.15, 0, 0);

        this.playerPos.set(wx, wy, wz);
        this.playerYaw = baseYaw;
        this.hudState.speedKmh = Math.round(Math.abs(this.halfPipeVel) * 3.6);
      } else {
        this.playerRig.root.getWorldPosition(_worldRidePos);
        this.playerPos.copy(_worldRidePos);
      }
    }

    // 2. Friendly Cats & Dogs strolling around sidewalks & parks (chunk-gated & population-scaled)
    const cm = this.world.chunkManager;
    const popFraction = this.getPopulationFraction();
    for (let i = 0; i < this.petAnimals.length; i++) {
      const pet = this.petAnimals[i];
      if (pet.popRank >= popFraction) {
        pet.mesh.group.visible = false;
        continue;
      }
      if (!cm.isCoordInActiveChunk(pet.x, pet.z, 0)) {
        const pt = sampleNearbyRoadPoint(this.playerPos.x, this.playerPos.z, 24, 110, i * 19, true);
        if (pt) {
          const sideSign = i % 2 === 0 ? 1 : -1;
          const nx = pt.x + Math.cos(pt.yaw) * 6.4 * sideSign;
          const nz = pt.z - Math.sin(pt.yaw) * 6.4 * sideSign;
          if (!getWaterSurfaceAndDepth(nx, nz).inWater && cm.isCoordInActiveChunk(nx, nz, 0)) {
            pet.anchorX = nx;
            pet.anchorZ = nz;
            pet.dirX = Math.sin(pt.yaw);
            pet.dirZ = Math.cos(pt.yaw);
            pet.offset = 0;
            pet.x = nx;
            pet.z = nz;
          }
        }
      }
      const visible = cm.isCoordInActiveChunk(pet.x, pet.z, 0);
      pet.mesh.group.visible = visible;
      if (!visible) continue;

      pet.offset += pet.dir * pet.speed * dt;
      if (pet.offset > pet.span) {
        pet.offset = pet.span;
        pet.dir = -1;
      } else if (pet.offset < -pet.span) {
        pet.offset = -pet.span;
        pet.dir = 1;
      }
      pet.x = pet.anchorX + pet.dirX * pet.offset;
      pet.z = pet.anchorZ + pet.dirZ * pet.offset;

      pet.mesh.group.position.set(pet.x, this.world.getGroundHeight(pet.x, pet.z), pet.z);
      pet.mesh.group.rotation.y = Math.atan2(pet.dirX * pet.dir, pet.dirZ * pet.dir);
      pet.phase += dt * (pet.kind === 'dog' ? 11.5 : 9.2);
      const legSwing = Math.sin(pet.phase) * 0.55;
      pet.mesh.legs[0].rotation.x = legSwing;
      pet.mesh.legs[3].rotation.x = legSwing;
      pet.mesh.legs[1].rotation.x = -legSwing;
      pet.mesh.legs[2].rotation.x = -legSwing;
      pet.mesh.tailPivot.rotation.y = Math.sin(elapsed * (pet.kind === 'dog' ? 9.5 : 3.8) + i) * 0.45;
    }

    // 3. Soaring Sky Birds circling gracefully overhead (chunk-gated & population-scaled)
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      if (b.popRank >= popFraction) {
        b.mesh.group.visible = false;
        continue;
      }
      if (!cm.isCoordInActiveChunk(b.centerX, b.centerZ, 1)) {
        b.centerX = this.playerPos.x + Math.cos(i * 1.7) * 52;
        b.centerZ = this.playerPos.z + Math.sin(i * 1.7) * 52;
      }
      b.angle += b.angularSpeed * dt;
      const bx = b.centerX + Math.cos(b.angle) * b.radiusX;
      const bz = b.centerZ + Math.sin(b.angle) * b.radiusZ;
      const inChunk = cm.isCoordInActiveChunk(bx, bz, 1);
      b.mesh.group.visible = inChunk;
      if (!inChunk) continue;
      const by = b.altitude + Math.sin(elapsed * 1.4 + b.flapPhase) * 1.6;
      const vx = -Math.sin(b.angle) * b.radiusX * b.angularSpeed;
      const vz = Math.cos(b.angle) * b.radiusZ * b.angularSpeed;
      b.mesh.group.position.set(bx, by, bz);
      b.mesh.group.rotation.y = Math.atan2(vx, vz);
      const flap = Math.sin(elapsed * b.flapSpeed + b.flapPhase) * 0.68;
      b.mesh.leftWing.rotation.z = flap;
      b.mesh.rightWing.rotation.z = -flap;
    }
  }

  private updateFishingVisualsFrame(dt: number, elapsed: number) {
    const state = this.hudState.fishingState;
    if (state === 'idle' || !this.fishingVisuals) {
      if (this.fishingVisuals && (this.fishingVisuals.line.visible || this.fishingVisuals.fishPivot.visible)) {
        this.fishingVisuals.hideAll();
      }
      return;
    }

    const fromBoat = this.activeVehicle?.type === 'boat';

    if (state === 'waiting') {
      // Gentle calm bobbing on the actual river/lake water surface + soft catenary line
      const calmWave = Math.sin(elapsed * 3.2) * 0.032;
      this.fishingBobberPos.set(this.fishingCastOrigin.x, this.fishingWaterY + calmWave, this.fishingCastOrigin.z);
      this.playerRig.bobber.visible = true;
      this.playerRig.bobber.position.copy(this.fishingBobberPos);

      // Held calmly in true right hand (-X = leftArmPivot) while true left hand (+X = rightArmPivot) rests naturally
      const armBaseX = fromBoat ? -0.42 : -0.36;
      const armBaseY = fromBoat ? 0.22 : 0.05;
      this.playerRig.torso.rotation.x = THREE.MathUtils.damp(this.playerRig.torso.rotation.x, 0, 8, dt);
      this.playerRig.leftArmPivot.rotation.x = THREE.MathUtils.damp(
        this.playerRig.leftArmPivot.rotation.x,
        armBaseX + Math.sin(elapsed * 1.8) * 0.02,
        6,
        dt
      );
      this.playerRig.leftArmPivot.rotation.y = THREE.MathUtils.damp(
        this.playerRig.leftArmPivot.rotation.y,
        armBaseY,
        6,
        dt
      );
      this.playerRig.leftArmPivot.rotation.z = THREE.MathUtils.damp(
        this.playerRig.leftArmPivot.rotation.z,
        -0.12,
        6,
        dt
      );
      this.playerRig.leftElbowPivot.rotation.x = THREE.MathUtils.damp(
        this.playerRig.leftElbowPivot.rotation.x,
        fromBoat ? -0.82 : -0.78,
        6,
        dt
      );
      // True left arm rests relaxed while waiting (right-hand cast/hold)
      this.playerRig.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.rightArmPivot.rotation.x, -0.08, 6, dt);
      this.playerRig.rightArmPivot.rotation.y = THREE.MathUtils.damp(this.playerRig.rightArmPivot.rotation.y, 0, 6, dt);
      this.playerRig.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.playerRig.rightArmPivot.rotation.z, 0.16, 6, dt);
      this.playerRig.rightElbowPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.rightElbowPivot.rotation.x, -0.18, 6, dt);

      // Rod points forward and slightly upward (~10 degrees above horizontal)
      const waitElevDeg = 10 + Math.sin(elapsed * 2.1) * 0.6;
      const waitTargetTheta = Math.PI / 2 - THREE.MathUtils.degToRad(waitElevDeg);
      const waitArmSumX =
        this.playerRig.torso.rotation.x +
        this.playerRig.leftArmPivot.rotation.x +
        this.playerRig.leftElbowPivot.rotation.x +
        Math.PI * 0.34;
      this.playerRig.fishingRod.rotation.set(waitTargetTheta - waitArmSumX, 0, 0);

      // Relaxed minimal rod tip droop while waiting for a bite
      this.fishingRodBendForward = THREE.MathUtils.damp(
        this.fishingRodBendForward,
        0.07 + Math.sin(elapsed * 2.4) * 0.018,
        6,
        dt
      );
      this.fishingRodBendSide = THREE.MathUtils.damp(this.fishingRodBendSide, 0, 6, dt);
      applyFishingRodBend(this.playerRig.fishingRod, this.fishingRodBendForward, this.fishingRodBendSide);

      this.getRodTipWorldPosition(this._rodTipWorld);
      this.fishingVisuals.fishPivot.visible = false;
      this.fishingVisuals.updateLine(this._rodTipWorld, this.fishingBobberPos, 0.28, 0, false, elapsed);
      this.fishingVisuals.updateSplashRings(
        dt,
        this.fishingBobberPos.x,
        this.fishingWaterY,
        this.fishingBobberPos.z,
        true,
        false
      );
      return;
    }

    if (state === 'biting') {
      // 1. Random directional fish dragging & surge bursts across the water
      this.fishingFishMoveTimer -= dt;
      if (this.fishingFishMoveTimer <= 0) {
        this.pickRandomFishDragTarget(false);
      }
      this.fishingFishSurgeTimer = Math.max(0, this.fishingFishSurgeTimer - dt);
      const isSurging = this.fishingFishSurgeTimer > 0;

      // 2. Hold-to-pull tug-of-war struggle vs fish size resistance
      const sizeTier = this.pendingCaughtFish?.size || 'Sedang';
      const sizeResist =
        sizeTier === 'Super Besar'
          ? 1.76
          : sizeTier === 'Jumbo'
          ? 1.48
          : sizeTier === 'Sangat Besar'
          ? 1.32
          : sizeTier === 'Besar'
          ? 1.2
          : sizeTier === 'Cukup Besar'
          ? 1.1
          : sizeTier === 'Kecil'
          ? 0.86
          : 1.0;

      if (this.fishingPullHeld) {
        const pullGain = ((isSurging ? 29 : 46) / Math.pow(sizeResist, 0.55)) * dt;
        this.fishingProgress = Math.min(100, this.fishingProgress + pullGain);
        this.fishingTension = THREE.MathUtils.damp(this.fishingTension, isSurging ? 90 : 58, 6.5, dt);
        this.fishingReelSoundTimer -= dt;
        if (this.fishingReelSoundTimer <= 0) {
          this.fishingReelSoundTimer = isSurging ? 0.11 : 0.14;
          soundSystem.playReelClick(this.fishingTension / 100);
        }
      } else {
        const dragLoss = (isSurging ? 22 : 12.5) * sizeResist * dt;
        this.fishingProgress = Math.max(0, this.fishingProgress - dragLoss);
        this.fishingTension = THREE.MathUtils.damp(this.fishingTension, isSurging ? 48 : 20, 5.5, dt);
        this.fishingTimer -= dt;
      }

      if (this.fishingProgress >= 100) {
        this.catchFishNow();
        return;
      }
      if (this.fishingProgress <= 0 || (!this.fishingPullHeld && this.fishingTimer <= 0)) {
        this.showNotification('Ikan berhasil kabur melepaskan diri! Tahan tombol TARIK untuk melawan.');
        this.cancelFishing();
        return;
      }

      // 3. Move bobber & line entry point toward random fish target (reeling pulls closer to player!)
      const actorPos = this.activeVehicle ? this.activeVehicle.group.position : this.playerPos;
      const pullRatio = (this.fishingProgress / 100) * (this.fishingPullHeld ? 0.52 : 0.28);
      const desiredX = THREE.MathUtils.lerp(this.fishingBobberTarget.x, actorPos.x + Math.sin(this.playerYaw) * 1.7, pullRatio);
      const desiredZ = THREE.MathUtils.lerp(this.fishingBobberTarget.z, actorPos.z + Math.cos(this.playerYaw) * 1.7, pullRatio);

      const moveSpeed = isSurging ? 7.8 : 4.8;
      this.fishingBobberPos.x = THREE.MathUtils.damp(this.fishingBobberPos.x, desiredX, moveSpeed, dt);
      this.fishingBobberPos.z = THREE.MathUtils.damp(this.fishingBobberPos.z, desiredZ, moveSpeed, dt);

      // Lively fish-thrash jitter & underwater dive bob
      const thrashAmp = isSurging ? 0.17 : 0.08;
      const bobDrawX = this.fishingBobberPos.x + Math.sin(elapsed * 26) * thrashAmp;
      const bobDrawZ = this.fishingBobberPos.z + Math.cos(elapsed * 23) * thrashAmp;
      const submergeDip = isSurging ? -0.15 : -0.05;
      const bobDrawY = this.fishingWaterY + submergeDip + Math.sin(elapsed * 24) * 0.09;

      this.playerRig.bobber.visible = true;
      this.playerRig.bobber.position.set(bobDrawX, bobDrawY, bobDrawZ);

      // 4. Two-handed rod pull pose (true right hand holds handle, left hand assists) & rod pumped between 60-100 degrees!
      const dx = bobDrawX - actorPos.x;
      const dz = bobDrawZ - actorPos.z;
      const horizLen = Math.max(0.2, Math.hypot(dx, dz));
      const rightX = Math.cos(this.playerYaw);
      const rightZ = -Math.sin(this.playerYaw);
      const lateralDot = (dx * rightX + dz * rightZ) / horizLen;
      const rodSwivelY = THREE.MathUtils.clamp(lateralDot * 0.38, -0.35, 0.35) + (fromBoat ? 0.16 : 0);

      const tensionNorm = THREE.MathUtils.clamp(this.fishingTension / 100, 0, 1);
      const pumpWave = 0.5 + 0.5 * Math.sin(elapsed * (this.fishingPullHeld ? 5.2 : 3.0));
      const targetArmX = this.fishingPullHeld
        ? -1.06 - tensionNorm * 0.22 - pumpWave * 0.16
        : -0.82 - pumpWave * 0.10;
      const targetElbowX = this.fishingPullHeld
        ? -0.86 - tensionNorm * 0.16 - pumpWave * 0.08
        : -0.72 + Math.sin(elapsed * 14) * 0.05;

      // Slight lean back while pulling with both hands
      this.playerRig.torso.rotation.x = THREE.MathUtils.damp(
        this.playerRig.torso.rotation.x,
        this.fishingPullHeld ? -0.16 - tensionNorm * 0.08 - pumpWave * 0.05 : -0.06,
        8,
        dt
      );

      // True right arm (-X = leftArmPivot) holds the rod handle pulled slightly inward toward body center
      this.playerRig.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.leftArmPivot.rotation.x, targetArmX, 11, dt);
      this.playerRig.leftArmPivot.rotation.y = THREE.MathUtils.damp(this.playerRig.leftArmPivot.rotation.y, rodSwivelY + 0.14, 9, dt);
      this.playerRig.leftArmPivot.rotation.z = THREE.MathUtils.damp(
        this.playerRig.leftArmPivot.rotation.z,
        0.08 + lateralDot * 0.16,
        9,
        dt
      );
      this.playerRig.leftElbowPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.leftElbowPivot.rotation.x, targetElbowX, 11, dt);

      // True left arm (+X = rightArmPivot) reaches forward & inward to grip and pull the rod shaft with both hands!
      this.playerRig.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.rightArmPivot.rotation.x, targetArmX - 0.12, 11, dt);
      this.playerRig.rightArmPivot.rotation.y = THREE.MathUtils.damp(this.playerRig.rightArmPivot.rotation.y, rodSwivelY - 0.44, 9, dt);
      this.playerRig.rightArmPivot.rotation.z = THREE.MathUtils.damp(
        this.playerRig.rightArmPivot.rotation.z,
        -0.36 + lateralDot * 0.12,
        9,
        dt
      );
      this.playerRig.rightElbowPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.rightElbowPivot.rotation.x, targetElbowX - 0.18, 11, dt);

      // Move & lift rod smoothly between 60° and 100° while fighting/pulling the fish!
      const pullElevDeg = this.fishingPullHeld
        ? THREE.MathUtils.clamp(68 + tensionNorm * 20 + pumpWave * 12, 60, 100)
        : THREE.MathUtils.clamp(60 + pumpWave * 16 + (isSurging ? 6 : 0), 60, 84);
      const pullTargetTheta = Math.PI / 2 - THREE.MathUtils.degToRad(pullElevDeg);
      const pullArmSumX =
        this.playerRig.torso.rotation.x +
        this.playerRig.leftArmPivot.rotation.x +
        this.playerRig.leftElbowPivot.rotation.x +
        Math.PI * 0.34;
      this.playerRig.fishingRod.rotation.set(pullTargetTheta - pullArmSumX, 0, 0);

      // 4b. Bend the flexible rod tip into a deep curved fighting arch (melengkung) when pulling the fish!
      const sizeBendBonus = (sizeResist - 0.85) * 0.45;
      const tipTremble = Math.sin(elapsed * 30) * (this.fishingPullHeld ? 0.09 + tensionNorm * 0.08 : 0.05);
      const targetBendFwd = this.fishingPullHeld
        ? 1.35 + tensionNorm * 0.58 + (isSurging ? 0.25 : 0) + sizeBendBonus + tipTremble
        : 0.92 + (isSurging ? 0.32 : 0) + sizeBendBonus * 0.6 + tipTremble;
      const targetBendSide = -lateralDot * (this.fishingPullHeld ? 0.58 + tensionNorm * 0.32 : 0.36);

      this.fishingRodBendForward = THREE.MathUtils.damp(this.fishingRodBendForward, targetBendFwd, 12, dt);
      this.fishingRodBendSide = THREE.MathUtils.damp(this.fishingRodBendSide, targetBendSide, 10, dt);
      applyFishingRodBend(this.playerRig.fishingRod, this.fishingRodBendForward, this.fishingRodBendSide);

      // 5. Update taut, vibrating 3D fishing line from the bent rod tip & active water splash ripples
      this.getRodTipWorldPosition(this._rodTipWorld);
      this._fishHookWorld.set(bobDrawX, bobDrawY, bobDrawZ);
      const lineSag = this.fishingPullHeld ? 0.025 : 0.11;
      this.fishingVisuals.fishPivot.visible = false;
      this.fishingVisuals.updateLine(
        this._rodTipWorld,
        this._fishHookWorld,
        lineSag,
        tensionNorm,
        true,
        elapsed
      );
      this.fishingVisuals.updateSplashRings(dt, bobDrawX, this.fishingWaterY, bobDrawZ, true, true);

      // 6. Throttled HUD sync (~14 Hz) so tug-of-war bar updates smoothly without React churn
      this.hudState.fishingProgress = Math.round(this.fishingProgress);
      this.hudState.fishingTension = Math.round(this.fishingTension);
      this.hudState.fishingPulling = this.fishingPullHeld;
      this.hudState.fishingFishSurging = isSurging;
      this.hudState.fishingPullDir = this.fishingPullDir;
      this.fishingHudEmitTimer += dt;
      if (this.fishingHudEmitTimer >= 0.07) {
        this.fishingHudEmitTimer = 0;
        this.emitHUD();
      }
      return;
    }

    if (state === 'caught') {
      this.fishingCatchAnimTimer += dt;
      const t = this.fishingCatchAnimTimer;

      // Character raises fishing rod proudly with true right hand (-X = leftArmPivot) to showcase the hooked fish!
      const raiseArmX = fromBoat ? -1.12 : -1.18;
      const raiseArmY = fromBoat ? 0.18 : -0.08;
      this.playerRig.torso.rotation.x = THREE.MathUtils.damp(this.playerRig.torso.rotation.x, 0, 8, dt);
      this.playerRig.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.leftArmPivot.rotation.x, raiseArmX, 8.5, dt);
      this.playerRig.leftArmPivot.rotation.y = THREE.MathUtils.damp(this.playerRig.leftArmPivot.rotation.y, raiseArmY, 8.5, dt);
      this.playerRig.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.playerRig.leftArmPivot.rotation.z, -0.14, 8.5, dt);
      this.playerRig.leftElbowPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.leftElbowPivot.rotation.x, -0.52, 8.5, dt);
      this.playerRig.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.rightArmPivot.rotation.x, -0.08, 8.5, dt);
      this.playerRig.rightArmPivot.rotation.y = THREE.MathUtils.damp(this.playerRig.rightArmPivot.rotation.y, 0, 8.5, dt);
      this.playerRig.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.playerRig.rightArmPivot.rotation.z, 0.16, 8.5, dt);
      this.playerRig.rightElbowPivot.rotation.x = THREE.MathUtils.damp(this.playerRig.rightElbowPivot.rotation.x, -0.18, 8.5, dt);

      const caughtSize = this.hudState.lastCaughtFish?.size || 'Sedang';
      const caughtKg = this.hudState.lastCaughtFish?.weight ?? 1.2;
      const caughtElevDeg = caughtSize === 'Super Besar' ? 80 : caughtSize === 'Jumbo' ? 73 : 68;
      const caughtTargetTheta = Math.PI / 2 - THREE.MathUtils.degToRad(caughtElevDeg);
      const caughtArmSumX =
        this.playerRig.torso.rotation.x +
        this.playerRig.leftArmPivot.rotation.x +
        this.playerRig.leftElbowPivot.rotation.x +
        Math.PI * 0.34;
      this.playerRig.fishingRod.rotation.set(caughtTargetTheta - caughtArmSumX, 0, 0);

      // Rod tip bends realistically under the caught fish's weight (tiny fish = slight bend, human-sized fish = deep dramatic droop!)
      const weightDroop = THREE.MathUtils.clamp(0.18 + Math.pow(caughtKg, 0.44) * 0.16, 0.2, 0.94);
      const launchDuration = 0.58;
      const targetCaughtBendFwd =
        t < launchDuration
          ? THREE.MathUtils.lerp(1.05, weightDroop, t / launchDuration)
          : weightDroop + Math.sin(elapsed * 14) * 0.055;
      const targetCaughtBendSide = t < launchDuration ? 0 : -this.fishingCatchPendulumZ * 0.55;
      this.fishingRodBendForward = THREE.MathUtils.damp(this.fishingRodBendForward, targetCaughtBendFwd, 10, dt);
      this.fishingRodBendSide = THREE.MathUtils.damp(this.fishingRodBendSide, targetCaughtBendSide, 10, dt);
      applyFishingRodBend(this.playerRig.fishingRod, this.fishingRodBendForward, this.fishingRodBendSide);

      this.getRodTipWorldPosition(this._rodTipWorld);
      const fishVisualLen = getFishVisualLength(caughtSize, caughtKg);
      const baseDropLen = caughtSize === 'Super Besar' ? 0.26 : caughtSize === 'Jumbo' ? 0.56 : 0.84;
      const actorBaseY = this.activeVehicle ? this.activeVehicle.group.position.y : this.playerPos.y;
      const minSafeHookY = actorBaseY + fishVisualLen + 0.06;
      const clampedAnchorY = Math.max(this._rodTipWorld.y - baseDropLen, minSafeHookY);
      const lineDropLen = Math.max(0.18, this._rodTipWorld.y - clampedAnchorY);
      this._fishBaseAnchor.set(this._rodTipWorld.x, clampedAnchorY, this._rodTipWorld.z);

      if (t < launchDuration) {
        // Stage A: Fish launches dramatically upward out of the water in a parabolic arc!
        const u = THREE.MathUtils.clamp(t / launchDuration, 0, 1);
        const easeU = 1 - Math.pow(1 - u, 2.2);
        this._fishHookWorld.lerpVectors(this.fishingCatchLaunchStart, this._fishBaseAnchor, easeU);
        this._fishHookWorld.y += Math.sin(u * Math.PI) * (caughtSize === 'Super Besar' ? 2.35 : 1.95);

        this.fishingVisuals.animateHookedFish(this._fishHookWorld, 'launch', t, this.playerYaw, elapsed, 0, 0);
        this.fishingVisuals.updateLine(this._rodTipWorld, this._fishHookWorld, 0.04 * (1 - u), 0.18, false, elapsed);
      } else {
        // Stage B: Fish dangles from the hook below the raised rod tip while swinging & wiggling!
        const stiffness = 14.5;
        const damping = 2.6;
        // Fish flopping imparts gentle continuous pendulum kicks so the hanging line stays alive
        const flopKickX = Math.sin(elapsed * 9.5) * 0.85;
        const flopKickZ = Math.cos(elapsed * 11.2) * 1.15;
        this.fishingCatchPendulumVelX += (-stiffness * this.fishingCatchPendulumX - damping * this.fishingCatchPendulumVelX + flopKickX) * dt;
        this.fishingCatchPendulumVelZ += (-stiffness * this.fishingCatchPendulumZ - damping * this.fishingCatchPendulumVelZ + flopKickZ) * dt;
        this.fishingCatchPendulumX = THREE.MathUtils.clamp(this.fishingCatchPendulumX + this.fishingCatchPendulumVelX * dt, -0.45, 0.45);
        this.fishingCatchPendulumZ = THREE.MathUtils.clamp(this.fishingCatchPendulumZ + this.fishingCatchPendulumVelZ * dt, -0.52, 0.52);

        const swingHookY = Math.max(
          minSafeHookY,
          this._rodTipWorld.y - Math.cos(this.fishingCatchPendulumZ) * Math.cos(this.fishingCatchPendulumX) * lineDropLen
        );
        this._fishHookWorld.set(
          this._rodTipWorld.x + Math.sin(this.fishingCatchPendulumZ) * lineDropLen,
          swingHookY,
          this._rodTipWorld.z + Math.sin(this.fishingCatchPendulumX) * lineDropLen
        );

        this.fishingVisuals.animateHookedFish(
          this._fishHookWorld,
          'dangle',
          t - launchDuration,
          this.playerYaw,
          elapsed,
          this.fishingCatchPendulumX,
          this.fishingCatchPendulumZ
        );
        this.fishingVisuals.updateLine(this._rodTipWorld, this._fishHookWorld, 0.012, 0.05, false, elapsed);
      }

      // Position red bobber right along the fishing line above the hooked fish!
      this.playerRig.bobber.visible = true;
      this.playerRig.bobber.position.lerpVectors(this._rodTipWorld, this._fishHookWorld, 0.66);

      // Let burst splash rings fade naturally on the water surface
      this.fishingVisuals.updateSplashRings(
        dt,
        this.fishingCatchLaunchStart.x,
        this.fishingWaterY,
        this.fishingCatchLaunchStart.z,
        false,
        true
      );

      // After 3.85s showcasing the dangling wiggling fish, neatly stow the fishing rod!
      if (t >= 3.85) {
        this.cancelFishing();
      }
    }
  }

  private updateDayNightAndWater(dt: number, elapsed: number) {
    this.elapsedTime = elapsed;
    if (this.world.chunkManager.hasVisibleWater()) {
      this.waterWaveThrottle++;
      if (!this.isMobileDevice || (this.waterWaveThrottle & 1) === 0) {
        updateWaterWaves(elapsed);
      }
    }
    this.updateFishingVisualsFrame(dt, elapsed);

    // Wrap volumetric clouds dynamically around player position so infinite sky always has clouds
    const cloudChildren = this.world.clouds.children;
    for (let i = 0; i < cloudChildren.length; i++) {
      const c = cloudChildren[i];
      c.position.x += dt * (0.9 + (i % 3) * 0.35);
      if (c.position.x - this.playerPos.x > 780) c.position.x = this.playerPos.x - 780;
      if (c.position.x - this.playerPos.x < -780) c.position.x = this.playerPos.x + 780;
      if (c.position.z - this.playerPos.z > 780) c.position.z = this.playerPos.z - 780;
      if (c.position.z - this.playerPos.z < -780) c.position.z = this.playerPos.z + 780;
    }

    const timeSpeed = this.saveData.settings.timeSpeed;
    const deltaHours = dt * 0.12 * timeSpeed;
    this.hudState.timeOfDay = (this.hudState.timeOfDay + deltaHours) % 24;
    this.consumeStaminaHours(deltaHours);
    const hour = this.hudState.timeOfDay;

    const dayAngle = ((hour - 6) / 24) * Math.PI * 2;
    const sunElevation = Math.sin(dayAngle);
    const dayFactor = THREE.MathUtils.smoothstep(sunElevation, -0.22, 0.28);

    if (sunElevation > 0.25) {
      _skyColor.lerpColors(_sunsetColor, _noonColor, Math.min(1, (sunElevation - 0.25) * 1.5));
    } else if (sunElevation > -0.22) {
      _skyColor.lerpColors(_nightColor, _sunsetColor, (sunElevation + 0.22) / 0.47);
    } else {
      _skyColor.copy(_nightColor);
    }

    const snowCov = getSnowCoverage(this.playerPos.x, this.playerPos.z);
    if (this.weatherIntensity > 0.005) {
      const dayBlend = THREE.MathUtils.clamp((sunElevation + 0.22) / 0.55, 0, 1);
      _overcastNightCol.lerpColors(_rainNightSkyColor, _snowNightSkyColor, snowCov);
      _overcastDayCol.lerpColors(_rainDaySkyColor, _snowDaySkyColor, snowCov);
      _overcastTarget.lerpColors(_overcastNightCol, _overcastDayCol, dayBlend);
      _skyColor.lerp(_overcastTarget, this.weatherIntensity * 0.65);
    }

    // Atmospheric night lighting — clearly distinct from daytime, slightly lifted for crisp visibility
    const nightFactor = 1 - dayFactor;
    const flash = this.lightningFlashIntensity;
    if (flash > 0.005) {
      _skyColor.lerp(_lightningSkyColor, flash * (0.45 + 0.36 * nightFactor));
    }

    this.scene.background = _skyColor;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(_skyColor);
      this.scene.fog.density = this.baseFogDensity * (1 + this.weatherIntensity * (0.48 + snowCov * 0.25));
    }

    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.28, 1.0, dayFactor) + flash * 0.55;
    this.sunLight.color.lerpColors(_moonSunColor, _daySunColor, dayFactor);
    if (flash > 0.005) {
      this.sunLight.color.lerp(_lightningSkyColor, flash * 0.65);
    }
    this.sunLight.intensity =
      THREE.MathUtils.lerp(0.38, 1.95, dayFactor) * (1 - this.weatherIntensity * 0.42) + flash * 1.85;
    this.sunLight.position.set(
      this.playerPos.x + Math.cos(dayAngle) * 85,
      Math.max(15, Math.sin(dayAngle) * 95),
      this.playerPos.z + 45
    );
    this.sunLight.target.position.copy(this.playerPos);
    this.sunLight.target.updateMatrixWorld();

    this.hemiLight.color.lerpColors(_nightHemiSkyColor, _dayHemiSkyColor, dayFactor);
    if (flash > 0.005) {
      this.hemiLight.color.lerp(_lightningSkyColor, flash * 0.72);
    }
    this.hemiLight.groundColor.lerpColors(_nightHemiGroundColor, _dayHemiGroundColor, dayFactor);
    this.hemiLight.intensity =
      THREE.MathUtils.lerp(0.32, 0.78, dayFactor) + this.weatherIntensity * snowCov * 0.08 + flash * 1.45;

    // Warm interior, window, bus stop, station, shop & house lamp lighting at night
    this.lastNightFactor = nightFactor;
    setWorldNightLighting(nightFactor);
    updateStreetLampGlowEffects(nightFactor, this.saveData.settings.graphicsQuality);
    updateNightLandmarkLights(nightFactor, elapsed);

    if (Math.abs(nightFactor - this.prevBulbNightFactor) >= 0.015) {
      this.prevBulbNightFactor = nightFactor;
      const bulbIntensity = THREE.MathUtils.lerp(0.18, 3.0, nightFactor);
      for (let i = 0; i < this.world.streetLightBulbs.length; i++) {
        this.world.streetLightBulbs[i].emissiveIntensity = bulbIntensity;
      }
    }

    const isNight = hour < 6.2 || hour > 18.2;
    if (isNight !== this.lastIsNight) {
      this.lastIsNight = isNight;
      // Update parked player-owned vehicles when day/night flips
      for (let i = 0; i < this.vehicles.length; i++) {
        const veh = this.vehicles[i];
        if (!veh.isNpcTraffic && veh !== this.activeVehicle) {
          this.updateVehicleLighting(veh, isNight, false, true, 0, false, true);
        }
      }
    }

    // Warm local interior/shelter PointLight when inside buildings, houses, stations, bus stops, or shops at night
    if (nightFactor > 0.15) {
      let insideOrSheltered = false;
      const px = this.playerPos.x;
      const py = this.playerPos.y;
      const pz = this.playerPos.z;
      const interiors = this.getActiveInteriors();
      for (let i = 0; i < interiors.length; i++) {
        const r = interiors[i];
        if (
          px >= r.minX - 1.5 &&
          px <= r.maxX + 1.5 &&
          pz >= r.minZ - 1.5 &&
          pz <= r.maxZ + 1.5 &&
          py >= (r.floorY ?? 0) - 0.8 &&
          py <= r.ceilingY + 0.5
        ) {
          insideOrSheltered = true;
          this.interiorWarmLight.position.set(px, Math.min(r.ceilingY - 0.45, py + 3.1), pz);
          break;
        }
      }
      if (!insideOrSheltered) {
        const zones = this.getActiveInteractZones();
        for (let i = 0; i < zones.length; i++) {
          const z = zones[i];
          if (
            z.type === 'bus_stop' ||
            z.type === 'bus_terminal' ||
            z.type === 'train_station' ||
            z.type === 'express_train_station' ||
            z.type === 'cable_car_station' ||
            z.type === 'retail_shop' ||
            z.type === 'fish_market' ||
            z.type === 'gas_station' ||
            z.type === 'workshop' ||
            z.type === 'car_shop'
          ) {
            if (Math.hypot(px - z.x, pz - z.z) <= z.radius + 4.5) {
              insideOrSheltered = true;
              this.interiorWarmLight.position.set(z.x, (z.y ?? py) + 3.4, z.z);
              break;
            }
          }
        }
      }
      this.interiorWarmLight.intensity = insideOrSheltered ? 12 * nightFactor : 0;
    } else if (this.interiorWarmLight.intensity !== 0) {
      this.interiorWarmLight.intensity = 0;
    }

    // Colorful festive PointLight over nearest Amusement Park or warm golden wash over Grand Suspension Bridge at night
    if (nightFactor > 0.12) {
      const px = this.playerPos.x;
      const pz = this.playerPos.z;
      let nearestParkDist = 92;
      let targetPark: AmusementParkAnimRefs | null = null;
      const allParks = [this.world.amusementPark, ...this.world.chunkManager.getActiveAmusementParks()];
      for (let i = 0; i < allParks.length; i++) {
        const pk = allParks[i];
        const d = Math.hypot(px - pk.worldOrigin.x, pz - pk.worldOrigin.z);
        if (d < nearestParkDist) {
          nearestParkDist = d;
          targetPark = pk;
        }
      }
      if (targetPark) {
        this.amusementNightLight.position.set(
          targetPark.worldOrigin.x,
          targetPark.worldOrigin.y + 12.5,
          targetPark.worldOrigin.z
        );
        this.amusementNightLight.color.setHSL((elapsed * 0.085) % 1, 0.88, 0.62);
        this.amusementNightLight.intensity = 34 * nightFactor;
      } else if (Math.abs(px) < 42 && pz > 96 && pz < 380) {
        const bridgeZ = THREE.MathUtils.clamp(pz, 118, 355);
        const bridgeY = this.world.getGroundHeight(0, bridgeZ);
        this.amusementNightLight.position.set(0, bridgeY + 9.5, bridgeZ);
        this.amusementNightLight.color.setHex(0xfde68a);
        this.amusementNightLight.intensity = 26 * nightFactor;
      } else if (this.amusementNightLight.intensity !== 0) {
        this.amusementNightLight.intensity = 0;
      }
    } else if (this.amusementNightLight.intensity !== 0) {
      this.amusementNightLight.intensity = 0;
    }

    // Real-time road-illuminating headlight SpotLight on player's active motorized vehicle at night
    const av = this.activeVehicle;
    const useHeadlightSpot =
      isNight &&
      av !== null &&
      av.type !== 'bicycle' &&
      av.type !== 'jetski' &&
      av.type !== 'boat';
    if (useHeadlightSpot && av) {
      const hdg = av.group.rotation.y;
      const fx = Math.sin(hdg);
      const fz = Math.cos(hdg);
      this.playerHeadlightSpot.intensity = 22;
      this.playerHeadlightSpot.position.set(
        av.group.position.x + fx * (av.halfLength * 0.9),
        av.group.position.y + 1.15,
        av.group.position.z + fz * (av.halfLength * 0.9)
      );
      this.playerHeadlightTarget.position.set(
        av.group.position.x + fx * 18,
        av.group.position.y + 0.25,
        av.group.position.z + fz * 18
      );
      this.playerHeadlightTarget.updateMatrixWorld();
    } else if (this.playerHeadlightSpot.intensity !== 0) {
      this.playerHeadlightSpot.intensity = 0;
    }
  }

  private updateVehicleLighting(
    v: VehicleInstance,
    isNight: boolean,
    braking: boolean,
    stopped: boolean,
    turnDir: -1 | 0 | 1,
    blinkOn: boolean,
    isParked: boolean
  ) {
    if (v.type === 'jetski' || v.type === 'boat') return;
    const headIntensity = isNight ? (isParked ? 0.25 : 2.8) : 0.08;
    for (let i = 0; i < v.headlightMats.length; i++) {
      v.headlightMats[i].emissiveIntensity = headIntensity;
    }
    const showBeams = isNight && !isParked && v.type !== 'bicycle' && v.type !== 'skateboard';
    for (let i = 0; i < v.headlightBeams.length; i++) {
      if (v.headlightBeams[i].visible !== showBeams) {
        v.headlightBeams[i].visible = showBeams;
      }
    }
    const brakeIntensity = !isParked && (braking || stopped) ? 3.2 : isNight && !isParked ? 0.72 : 0.12;
    for (let i = 0; i < v.brakeLights.length; i++) {
      v.brakeLights[i].emissiveIntensity = brakeIntensity;
    }
    const leftTurnIntensity = !isParked && turnDir > 0 && blinkOn ? 3.5 : 0.06;
    for (let i = 0; i < v.leftTurnLights.length; i++) {
      v.leftTurnLights[i].emissiveIntensity = leftTurnIntensity;
    }
    const rightTurnIntensity = !isParked && turnDir < 0 && blinkOn ? 3.5 : 0.06;
    for (let i = 0; i < v.rightTurnLights.length; i++) {
      v.rightTurnLights[i].emissiveIntensity = rightTurnIntensity;
    }
  }

  private initWeatherSystem(isMobile: boolean) {
    // 1. Rain Streaks (Single Draw-Call Dynamic LineSegments)
    this.rainCount = isMobile ? 520 : 920;
    this.rainPositions = new Float32Array(this.rainCount * 6);
    this.rainSpeeds = new Float32Array(this.rainCount);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 48;
      const ry = Math.random() * 26;
      const rz = (Math.random() - 0.5) * 48;
      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx - 0.14;
      this.rainPositions[idx + 4] = ry - 0.85;
      this.rainPositions[idx + 5] = rz + 0.06;
      this.rainSpeeds[i] = 25 + Math.random() * 9;
    }
    const rainGeo = new THREE.BufferGeometry();
    const rainAttr = new THREE.BufferAttribute(this.rainPositions, 3);
    rainAttr.setUsage(THREE.DynamicDrawUsage);
    rainGeo.setAttribute('position', rainAttr);
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);

    // 2. Soft Radial Snowflake Sprite & Swirling Snow Points
    const snowCanvas = document.createElement('canvas');
    snowCanvas.width = 32;
    snowCanvas.height = 32;
    const sctx = snowCanvas.getContext('2d')!;
    const grad = sctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.55, 'rgba(241,245,249,0.85)');
    grad.addColorStop(1, 'rgba(241,245,249,0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 32, 32);
    this.snowSpriteTex = new THREE.CanvasTexture(snowCanvas);

    this.snowCount = isMobile ? 460 : 840;
    this.snowCoords = new Float32Array(this.snowCount * 3);
    this.snowPositions = new Float32Array(this.snowCount * 3);
    this.snowSpeeds = new Float32Array(this.snowCount);
    this.snowPhases = new Float32Array(this.snowCount);
    for (let i = 0; i < this.snowCount; i++) {
      const sx = (Math.random() - 0.5) * 50;
      const sy = Math.random() * 26;
      const sz = (Math.random() - 0.5) * 50;
      const idx = i * 3;
      this.snowCoords[idx] = sx;
      this.snowCoords[idx + 1] = sy;
      this.snowCoords[idx + 2] = sz;
      this.snowPositions[idx] = sx;
      this.snowPositions[idx + 1] = sy;
      this.snowPositions[idx + 2] = sz;
      this.snowSpeeds[i] = 2.6 + Math.random() * 1.9;
      this.snowPhases[i] = Math.random() * Math.PI * 2;
    }
    const snowGeo = new THREE.BufferGeometry();
    const snowAttr = new THREE.BufferAttribute(this.snowPositions, 3);
    snowAttr.setUsage(THREE.DynamicDrawUsage);
    snowGeo.setAttribute('position', snowAttr);
    this.snowMat = new THREE.PointsMaterial({
      size: 0.36,
      map: this.snowSpriteTex,
      color: 0xf8fafc,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.snowPoints = new THREE.Points(snowGeo, this.snowMat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    this.scene.add(this.snowPoints);

    // Pre-allocated 3D Jagged Sky Lightning Bolt (7 main segments + 2 forked branch segments = 18 vertices)
    this.lightningBoltPositions = new Float32Array(18 * 3);
    const boltGeo = new THREE.BufferGeometry();
    const boltAttr = new THREE.BufferAttribute(this.lightningBoltPositions, 3);
    boltAttr.setUsage(THREE.DynamicDrawUsage);
    boltGeo.setAttribute('position', boltAttr);
    this.lightningBoltMat = new THREE.LineBasicMaterial({
      color: 0xf0f8ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.lightningBoltLine = new THREE.LineSegments(boltGeo, this.lightningBoltMat);
    this.lightningBoltLine.frustumCulled = false;
    this.lightningBoltLine.visible = false;
    this.scene.add(this.lightningBoltLine);
  }

  private initSakuraPetals(isMobile: boolean) {
    const petalCanvas = document.createElement('canvas');
    petalCanvas.width = 24;
    petalCanvas.height = 24;
    const pctx = petalCanvas.getContext('2d')!;
    const pGrad = pctx.createRadialGradient(12, 12, 1, 12, 12, 11);
    pGrad.addColorStop(0, 'rgba(255,228,242,1)');
    pGrad.addColorStop(0.55, 'rgba(249,168,212,0.92)');
    pGrad.addColorStop(1, 'rgba(244,114,182,0)');
    pctx.fillStyle = pGrad;
    pctx.fillRect(0, 0, 24, 24);
    this.sakuraSpriteTex = new THREE.CanvasTexture(petalCanvas);

    this.sakuraCount = isMobile ? 320 : 520;
    this.sakuraCoords = new Float32Array(this.sakuraCount * 3);
    this.sakuraPositions = new Float32Array(this.sakuraCount * 3);
    this.sakuraSpeeds = new Float32Array(this.sakuraCount);
    this.sakuraPhases = new Float32Array(this.sakuraCount);
    const minX = SAKURA_PARK_BOUNDS.minX - 2;
    const spanX = SAKURA_PARK_BOUNDS.maxX - SAKURA_PARK_BOUNDS.minX + 4;
    const minZ = SAKURA_PARK_BOUNDS.minZ - 2;
    const spanZ = SAKURA_PARK_BOUNDS.maxZ - SAKURA_PARK_BOUNDS.minZ + 4;

    for (let i = 0; i < this.sakuraCount; i++) {
      const px = minX + Math.random() * spanX;
      const py = 0.25 + Math.random() * 9.5;
      const pz = minZ + Math.random() * spanZ;
      const idx = i * 3;
      this.sakuraCoords[idx] = px;
      this.sakuraCoords[idx + 1] = py;
      this.sakuraCoords[idx + 2] = pz;
      this.sakuraPositions[idx] = px;
      this.sakuraPositions[idx + 1] = py;
      this.sakuraPositions[idx + 2] = pz;
      this.sakuraSpeeds[i] = 0.9 + Math.random() * 0.95;
      this.sakuraPhases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(this.sakuraPositions, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr);
    this.sakuraMat = new THREE.PointsMaterial({
      size: 0.42,
      map: this.sakuraSpriteTex,
      color: 0xfbcfe8,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.sakuraPoints = new THREE.Points(geo, this.sakuraMat);
    this.sakuraPoints.frustumCulled = false;
    this.sakuraPoints.visible = false;
    this.scene.add(this.sakuraPoints);
  }

  private updateSakuraAndCampfires(dt: number, elapsed: number) {
    const cm = this.world.chunkManager;
    // 1. Flicker Core Camping Area campfires + active Highland Riverside campfires
    const campMidX = (CAMPING_AREA_BOUNDS.minX + CAMPING_AREA_BOUNDS.maxX) * 0.5;
    const campMidZ = (CAMPING_AREA_BOUNDS.minZ + CAMPING_AREA_BOUNDS.maxZ) * 0.5;
    if (cm.isCoordInActiveChunk(campMidX, campMidZ, 0)) {
      for (let i = 0; i < this.world.campfireFlames.length; i++) {
        const fl = this.world.campfireFlames[i];
        const flickerY = 0.86 + Math.sin(elapsed * 13.5 + i * 2.1) * 0.18 + Math.sin(elapsed * 23 + i) * 0.08;
        const flickerXZ = 0.92 + Math.cos(elapsed * 10.2 + i * 1.4) * 0.1;
        fl.scale.set(flickerXZ, flickerY, flickerXZ);
        fl.rotation.y += dt * 1.6;
      }
    }
    const chunkCampFlames = cm.getActiveCampfireFlames();
    for (let i = 0; i < chunkCampFlames.length; i++) {
      const fl = chunkCampFlames[i];
      const flickerY = 0.86 + Math.sin(elapsed * 13.5 + (i + 7) * 2.1) * 0.18 + Math.sin(elapsed * 23 + i + 3) * 0.08;
      const flickerXZ = 0.92 + Math.cos(elapsed * 10.2 + (i + 5) * 1.4) * 0.1;
      fl.scale.set(flickerXZ, flickerY, flickerXZ);
      fl.rotation.y += dt * 1.6;
    }

    // 2. Drifting & swirling falling cherry blossoms inside Core Sakura Park OR nearest Highland Sakura Park
    let zoneId: string | null = null;
    let minX = SAKURA_PARK_BOUNDS.minX - 2;
    let maxX = SAKURA_PARK_BOUNDS.maxX + 2;
    let minZ = SAKURA_PARK_BOUNDS.minZ - 2;
    let maxZ = SAKURA_PARK_BOUNDS.maxZ + 2;
    let baseY = 0;

    const parkCx = (SAKURA_PARK_BOUNDS.minX + SAKURA_PARK_BOUNDS.maxX) * 0.5;
    const parkCz = (SAKURA_PARK_BOUNDS.minZ + SAKURA_PARK_BOUNDS.maxZ) * 0.5;
    if (
      cm.isCoordInActiveChunk(parkCx, parkCz, 1) &&
      Math.hypot(this.playerPos.x - parkCx, this.playerPos.z - parkCz) < 245
    ) {
      zoneId = 'core_sakura';
    } else {
      const activeHighlandSakuras = cm.getActiveSakuraSpots();
      let bestDist = 140;
      for (let i = 0; i < activeHighlandSakuras.length; i++) {
        const sp = activeHighlandSakuras[i];
        const d = Math.hypot(this.playerPos.x - sp.x, this.playerPos.z - sp.z);
        if (d < bestDist) {
          bestDist = d;
          zoneId = sp.id;
          const pad = sp.radius + 5;
          minX = sp.x - pad;
          maxX = sp.x + pad;
          minZ = sp.z - pad;
          maxZ = sp.z + pad;
          baseY = sp.baseY;
        }
      }
    }

    const nearSakura = zoneId !== null;
    this.sakuraPoints.visible = nearSakura;
    if (!nearSakura) return;

    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;

    if (this.activeSakuraZoneId !== zoneId) {
      this.activeSakuraZoneId = zoneId!;
      for (let i = 0; i < this.sakuraCount; i++) {
        const idx = i * 3;
        const rx = minX + Math.random() * spanX;
        const ry = baseY + 0.25 + Math.random() * 9.5;
        const rz = minZ + Math.random() * spanZ;
        this.sakuraCoords[idx] = rx;
        this.sakuraCoords[idx + 1] = ry;
        this.sakuraCoords[idx + 2] = rz;
      }
    }

    for (let i = 0; i < this.sakuraCount; i++) {
      const idx = i * 3;
      const ph = this.sakuraPhases[i];
      let x = this.sakuraCoords[idx] + Math.sin(elapsed * 1.15 + ph) * 1.2 * dt + 0.35 * dt;
      let y = this.sakuraCoords[idx + 1] - this.sakuraSpeeds[i] * dt;
      let z = this.sakuraCoords[idx + 2] + Math.cos(elapsed * 0.95 + ph * 1.4) * 1.05 * dt;

      if (x < minX) x += spanX;
      else if (x > maxX) x -= spanX;
      if (z < minZ) z += spanZ;
      else if (z > maxZ) z -= spanZ;
      if (y < baseY + 0.18) y = baseY + 9.2 + Math.random() * 1.2;

      this.sakuraCoords[idx] = x;
      this.sakuraCoords[idx + 1] = y;
      this.sakuraCoords[idx + 2] = z;

      this.sakuraPositions[idx] = x;
      this.sakuraPositions[idx + 1] = y;
      this.sakuraPositions[idx + 2] = z;
    }
    (this.sakuraPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private updateWeather(dt: number, elapsed: number) {
    if (this.snowRegionToastCooldown > 0) {
      this.snowRegionToastCooldown = Math.max(0, this.snowRegionToastCooldown - dt);
    }

    const px = this.playerPos.x;
    const py = this.playerPos.y;
    const pz = this.playerPos.z;
    const snowCov = getSnowCoverage(px, pz);
    const inSnowNow = snowCov >= 0.45;

    if (this.hudState.started && !this.hudState.paused && this.sleepTimer <= 0) {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        if (this.weatherMode === 'clear') {
          this.weatherMode = 'rain';
          this.weatherTimer = 24 + Math.random() * 26; // 24-50s shower
          const isNightNow = this.hudState.timeOfDay < 6.0 || this.hudState.timeOfDay >= 18.0;
          if (inSnowNow) {
            this.showNotification('Salju mulai turun di wilayah bersalju!');
          } else if (isNightNow) {
            this.showNotification('Hujan malam mulai turun...');
          } else {
            this.showNotification('Hujan mulai turun di kota...');
          }
        } else {
          this.weatherMode = 'clear';
          this.weatherTimer = 36 + Math.random() * 54; // 36-90s clear sky
          this.showNotification('Cuaca kembali cerah.');
        }
      }
    }

    if (inSnowNow !== this.wasInSnowRegion) {
      this.wasInSnowRegion = inSnowNow;
      if (this.hudState.started && this.snowRegionToastCooldown <= 0) {
        this.snowRegionToastCooldown = 8;
        if (inSnowNow && this.weatherMode === 'rain') {
          this.showNotification('Memasuki wilayah bersalju — hujan berubah menjadi salju!');
        } else if (inSnowNow) {
          this.showNotification('Memasuki wilayah bersalju.');
        }
      }
    }

    const targetIntensity = this.weatherMode === 'rain' ? 1 : 0;
    const blendRate = this.weatherMode === 'rain' ? 0.45 : 0.9;
    this.weatherIntensity += (targetIntensity - this.weatherIntensity) * Math.min(1, dt * blendRate);
    if (this.weatherMode === 'clear') {
      // Clean linear tail decay so rain visuals and audio finish promptly without lingering
      this.weatherIntensity = Math.max(0, this.weatherIntensity - dt * 0.12);
    }

    const rainStrength = this.weatherIntensity * (1 - snowCov);
    const snowStrength = this.weatherIntensity * snowCov;

    this.hudState.inSnowRegion = inSnowNow;
    this.hudState.weather =
      this.weatherIntensity < 0.08 ? 'clear' : snowStrength >= rainStrength ? 'snow' : 'rain';

    const rainAudioLevel =
      this.hudState.started &&
      !this.hudState.paused &&
      this.sleepTimer <= 0 &&
      this.hudState.weather === 'rain' &&
      rainStrength > 0.05
        ? rainStrength
        : 0;
    soundSystem.updateRainAmbience(rainAudioLevel);

    // Occasional Lightning Flashes in the Sky & Delayed Thunder during Rainstorms (never during snow)
    if (this.hudState.started && !this.hudState.paused && this.sleepTimer <= 0) {
      if (rainStrength > 0.35) {
        this.lightningCooldown -= dt;
        if (this.lightningCooldown <= 0) {
          this.lightningCooldown = 8.5 + Math.random() * 13.5; // Occasional strike every ~8.5-22s during rain
          this.lightningAge = 0;

          // Place jagged bolt in distant stormy sky roughly ahead of camera view so player catches the flash
          const strikeAng = this.camYaw + (Math.random() - 0.5) * 1.9;
          const strikeDist = 92 + Math.random() * 82;
          const baseX = px + Math.sin(strikeAng) * strikeDist;
          const baseZ = pz + Math.cos(strikeAng) * strikeDist;
          const topY = py + 86 + Math.random() * 20;
          const botY = py + 12 + Math.random() * 14;
          const perpX = Math.cos(strikeAng);
          const perpZ = -Math.sin(strikeAng);

          // Build 7-segment jagged main trunk + 2-segment forked side branch
          let prevX = baseX;
          let prevY = topY;
          let prevZ = baseZ;
          let branchStartX = baseX;
          let branchStartY = (topY + botY) * 0.55;
          let branchStartZ = baseZ;
          let ptr = 0;
          for (let s = 1; s <= 7; s++) {
            const frac = s / 7;
            const jitter = (Math.random() - 0.5) * 18;
            const nx = baseX + perpX * jitter;
            const ny = THREE.MathUtils.lerp(topY, botY, frac);
            const nz = baseZ + perpZ * jitter;
            this.lightningBoltPositions[ptr++] = prevX;
            this.lightningBoltPositions[ptr++] = prevY;
            this.lightningBoltPositions[ptr++] = prevZ;
            this.lightningBoltPositions[ptr++] = nx;
            this.lightningBoltPositions[ptr++] = ny;
            this.lightningBoltPositions[ptr++] = nz;
            if (s === 3) {
              branchStartX = nx;
              branchStartY = ny;
              branchStartZ = nz;
            }
            prevX = nx;
            prevY = ny;
            prevZ = nz;
          }
          const branchDir = Math.random() > 0.5 ? 1 : -1;
          const bMidX = branchStartX + perpX * (branchDir * (9 + Math.random() * 6));
          const bMidY = branchStartY - 11;
          const bMidZ = branchStartZ + perpZ * (branchDir * (9 + Math.random() * 6));
          const bEndX = bMidX + perpX * (branchDir * (7 + Math.random() * 5));
          const bEndY = bMidY - 12;
          const bEndZ = bMidZ + perpZ * (branchDir * (7 + Math.random() * 5));
          this.lightningBoltPositions[ptr++] = branchStartX;
          this.lightningBoltPositions[ptr++] = branchStartY;
          this.lightningBoltPositions[ptr++] = branchStartZ;
          this.lightningBoltPositions[ptr++] = bMidX;
          this.lightningBoltPositions[ptr++] = bMidY;
          this.lightningBoltPositions[ptr++] = bMidZ;
          this.lightningBoltPositions[ptr++] = bMidX;
          this.lightningBoltPositions[ptr++] = bMidY;
          this.lightningBoltPositions[ptr++] = bMidZ;
          this.lightningBoltPositions[ptr++] = bEndX;
          this.lightningBoltPositions[ptr++] = bEndY;
          this.lightningBoltPositions[ptr++] = bEndZ;
          (this.lightningBoltLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

          // Speed-of-sound delay: thunder follows the flash after 0.75s - 2.65s
          const distNorm = THREE.MathUtils.clamp((strikeDist - 92) / 82, 0, 1);
          this.pendingThunderDist = distNorm;
          this.pendingThunderTimer = 0.75 + distNorm * 1.9;
        }
      } else if (this.lightningCooldown > 7) {
        // Keep initial strike fairly timely when a new rainstorm rolls in
        this.lightningCooldown = 3.5 + Math.random() * 5.5;
      }

      if (this.pendingThunderTimer > 0) {
        this.pendingThunderTimer -= dt;
        if (this.pendingThunderTimer <= 0) {
          this.pendingThunderTimer = -1;
          soundSystem.playThunder(this.pendingThunderDist);
        }
      }
    }

    // Animate multi-flicker sky flash envelope (~0.44s duration)
    if (this.lightningAge < 0.44) {
      this.lightningAge += dt;
      const a = this.lightningAge;
      if (a < 0.06) {
        this.lightningFlashIntensity = 1.0;
      } else if (a < 0.11) {
        this.lightningFlashIntensity = 0.22;
      } else if (a < 0.18) {
        this.lightningFlashIntensity = 0.85;
      } else if (a < 0.44) {
        this.lightningFlashIntensity = Math.max(0, (1 - (a - 0.18) / 0.26) * 0.72);
      } else {
        this.lightningFlashIntensity = 0;
      }
      this.lightningBoltLine.visible = this.lightningFlashIntensity > 0.05;
      this.lightningBoltMat.opacity = Math.min(1, this.lightningFlashIntensity * 1.15);
    } else if (this.lightningFlashIntensity !== 0) {
      this.lightningFlashIntensity = 0;
      this.lightningBoltLine.visible = false;
      this.lightningBoltMat.opacity = 0;
    }

    // Gather ALL nearby roofed interiors (Core City + procedural chunks + houses + skyscrapers + tents)
    // and roofed public shelters (gas station, bus stops, stations, shops) so rain/snow NEVER falls indoors!
    const allInteriors = this.getActiveInteriors();
    const shelterMinX: number[] = [];
    const shelterMaxX: number[] = [];
    const shelterMinZ: number[] = [];
    const shelterMaxZ: number[] = [];
    const shelterCeilY: number[] = [];
    const cullSpan = 28;

    for (let i = 0; i < allInteriors.length; i++) {
      const r = allInteriors[i];
      if (
        r.maxX + 1.0 < px - cullSpan ||
        r.minX - 1.0 > px + cullSpan ||
        r.maxZ + 1.0 < pz - cullSpan ||
        r.minZ - 1.0 > pz + cullSpan
      ) {
        continue;
      }
      // Expand XZ by wall thickness (+0.65m) and ceiling by drop length (+1.15m) so angled drops never clip walls/ceilings
      shelterMinX.push(r.minX - 0.65);
      shelterMaxX.push(r.maxX + 0.65);
      shelterMinZ.push(r.minZ - 0.65);
      shelterMaxZ.push(r.maxZ + 0.65);
      shelterCeilY.push(r.ceilingY + 1.15);
    }

    // Also include roofed public canopies (Gas Station, Bus Stops, Stations, Retail Shops, Tunnels)
    const activeZones = this.getActiveInteractZones();
    for (let i = 0; i < activeZones.length; i++) {
      const z = activeZones[i];
      if (Math.abs(z.x - px) > cullSpan + 10 || Math.abs(z.z - pz) > cullSpan + 10) continue;
      let halfX = 0;
      let halfZ = 0;
      let ceilH = 0;
      if (z.type === 'gas_station') {
        halfX = 7.2;
        halfZ = 5.4;
        ceilH = 6.2;
      } else if (z.type === 'bus_stop' || z.type === 'bus_terminal') {
        halfX = 3.4;
        halfZ = 2.4;
        ceilH = 4.2;
      } else if (z.type === 'train_station' || z.type === 'express_train_station' || z.type === 'cable_car_station') {
        halfX = 8.5;
        halfZ = 4.8;
        ceilH = (z.y ?? 0) + 5.6;
      } else if (z.type === 'retail_shop' || z.type === 'fish_market') {
        halfX = 4.2;
        halfZ = 3.6;
        ceilH = (z.y ?? 0) + 4.8;
      }
      if (halfX > 0) {
        shelterMinX.push(z.x - halfX);
        shelterMaxX.push(z.x + halfX);
        shelterMinZ.push(z.z - halfZ);
        shelterMaxZ.push(z.z + halfZ);
        shelterCeilY.push(ceilH);
      }
    }

    // Core City West Tunnel (X = -135..-112, Z = 0) & North Tunnel (X = 0, Z = -135..-112)
    if (px < -82 && Math.abs(pz) < 36) {
      shelterMinX.push(-138);
      shelterMaxX.push(-109);
      shelterMinZ.push(-7.5);
      shelterMaxZ.push(7.5);
      shelterCeilY.push(7.8);
    }
    if (pz < -82 && Math.abs(px) < 36) {
      shelterMinX.push(-7.5);
      shelterMaxX.push(7.5);
      shelterMinZ.push(-138);
      shelterMaxZ.push(-109);
      shelterCeilY.push(7.8);
    }

    const shelterCount = shelterMinX.length;
    const isSheltered = (x: number, y: number, z: number): boolean => {
      for (let s = 0; s < shelterCount; s++) {
        if (
          x > shelterMinX[s] &&
          x < shelterMaxX[s] &&
          z > shelterMinZ[s] &&
          z < shelterMaxZ[s] &&
          y < shelterCeilY[s]
        ) {
          return true;
        }
      }
      return false;
    };

    const minY = py - 2.0;
    const maxY = minY + 26.0;

    if (rainStrength > 0.01) {
      this.rainLines.visible = true;
      this.rainMat.opacity = Math.min(0.54, rainStrength * 0.5);
      const halfSpan = 24;
      const vx = -3.6 * dt;
      const vz = 1.5 * dt;

      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 6;
        let rx = this.rainPositions[idx] + vx;
        let ry = this.rainPositions[idx + 1] - this.rainSpeeds[i] * dt;
        let rz = this.rainPositions[idx + 2] + vz;

        if (rx < px - halfSpan) rx += halfSpan * 2;
        else if (rx > px + halfSpan) rx -= halfSpan * 2;
        if (rz < pz - halfSpan) rz += halfSpan * 2;
        else if (rz > pz + halfSpan) rz -= halfSpan * 2;
        if (ry < minY) ry = maxY - (minY - ry) % 26.0;
        else if (ry > maxY) ry = minY + (ry - minY) % 26.0;

        this.rainPositions[idx] = rx;
        this.rainPositions[idx + 1] = ry;
        this.rainPositions[idx + 2] = rz;

        const inside = shelterCount > 0 && isSheltered(rx, ry, rz);
        if (inside) {
          this.rainPositions[idx + 3] = rx;
          this.rainPositions[idx + 4] = ry;
          this.rainPositions[idx + 5] = rz;
        } else {
          this.rainPositions[idx + 3] = rx - 0.14;
          this.rainPositions[idx + 4] = ry - 0.85;
          this.rainPositions[idx + 5] = rz + 0.06;
        }
      }
      (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    } else {
      this.rainLines.visible = false;
    }

    if (snowStrength > 0.01) {
      this.snowPoints.visible = true;
      this.snowMat.opacity = Math.min(0.92, snowStrength * 0.88);
      const halfSpan = 25;

      for (let i = 0; i < this.snowCount; i++) {
        const idx = i * 3;
        const ph = this.snowPhases[i];
        let sx = this.snowCoords[idx] + Math.sin(elapsed * 1.35 + ph) * 1.45 * dt;
        let sy = this.snowCoords[idx + 1] - this.snowSpeeds[i] * dt;
        let sz = this.snowCoords[idx + 2] + Math.cos(elapsed * 1.05 + ph * 1.3) * 1.15 * dt;

        if (sx < px - halfSpan) sx += halfSpan * 2;
        else if (sx > px + halfSpan) sx -= halfSpan * 2;
        if (sz < pz - halfSpan) sz += halfSpan * 2;
        else if (sz > pz + halfSpan) sz -= halfSpan * 2;
        if (sy < minY) sy = maxY - (minY - sy) % 26.0;
        else if (sy > maxY) sy = minY + (sy - minY) % 26.0;

        this.snowCoords[idx] = sx;
        this.snowCoords[idx + 1] = sy;
        this.snowCoords[idx + 2] = sz;

        const inside = shelterCount > 0 && isSheltered(sx, sy, sz);

        this.snowPositions[idx] = sx;
        this.snowPositions[idx + 1] = inside ? -500 : sy;
        this.snowPositions[idx + 2] = sz;
      }
      (this.snowPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    } else {
      this.snowPoints.visible = false;
    }
  }

  private checkLocationMissionsAndPrompts(dt: number) {
    // Fishing bite timer & hold-to-pull tug-of-war physics are updated inside updateFishingVisualsFrame!
    if (this.hudState.fishingState === 'waiting') {
      this.fishingTimer -= dt;
      if (this.fishingTimer <= 0) {
        this.pendingCaughtFish = this.rollCatchableFish();
        this.hudState.fishingState = 'biting';
        this.fishingProgress = 26;
        this.fishingTension = 36;
        this.fishingPullHeld = false;
        const isSuperGiant = this.pendingCaughtFish.size === 'Super Besar';
        const isJumboFish = this.pendingCaughtFish.size === 'Jumbo';
        this.fishingTimer = isSuperGiant ? 10.5 : isJumboFish ? 9.5 : 8.5;
        this.pickRandomFishDragTarget(true);
        if (isSuperGiant || isJumboFish) {
          this.fishingVisuals?.triggerBurstSplash(
            this.fishingBobberPos.x,
            this.fishingWaterY,
            this.fishingBobberPos.z,
            true
          );
          if (isSuperGiant) {
            this.showNotification('⚡ TARIKAN IKAN LANGKA SUPER BESAR! Tahan tombol TARIK sekuatnya!');
          } else {
            this.showNotification('🌊 Tarikan kuat! Ikan Jumbo menyambar umpan — tahan tombol TARIK!');
          }
        }
        this.hudState.fishingProgress = this.fishingProgress;
        this.hudState.fishingTension = this.fishingTension;
        this.hudState.fishingPulling = false;
        this.hudState.fishingFishSurging = this.fishingFishSurgeTimer > 0;
        this.hudState.fishingPullDir = this.fishingPullDir;
        soundSystem.playFishBite();
        this.emitHUD();
      }
    }

    if (this.notificationTimer > 0) {
      this.notificationTimer -= dt;
      if (this.notificationTimer <= 0) {
        this.hudState.notification = null;
        this.emitHUD();
      }
    }

    // Throttle proximity, parked-vehicle culling & mission spatial queries to ~8 Hz (huge CPU savings)
    this.promptCheckTimer += dt;
    if (this.promptCheckTimer < 0.12) return;
    this.promptCheckTimer = 0;

    // Distance-cull distant parked playable vehicles so they consume zero GPU draw calls
    const cullSq = this.isMobileDevice ? 115 * 115 : 220 * 220;
    for (let i = 0; i < this.vehicles.length; i++) {
      const veh = this.vehicles[i];
      if (veh === this.activeVehicle || veh.isNpcTraffic || veh.awaitingAutoReturn) continue;
      const dx = veh.group.position.x - this.playerPos.x;
      const dz = veh.group.position.z - this.playerPos.z;
      veh.group.visible = dx * dx + dz * dz < cullSq;
    }

    if (this.saveData.missionsActive) {
      if (Math.hypot(this.playerPos.x - 68, this.playerPos.z - 22) < 18) {
        this.advanceMission('m_lake', 1);
        const ml = this.missions.find((ms) => ms.id === 'm_timed_lake');
        if (ml && !ml.completed && (ml.timeLeftSec ?? 1) > 0) {
          this.advanceMission('m_timed_lake', 1);
        }
      }
      if (Math.hypot(this.playerPos.x - 217, this.playerPos.z - 196) < 26) {
        const ms = this.missions.find((it) => it.id === 'm_timed_sakura');
        if (ms && !ms.completed && (ms.timeLeftSec ?? 1) > 0) {
          this.advanceMission('m_timed_sakura', 1);
        }
      }
      if (Math.hypot(this.playerPos.x - 0, this.playerPos.z - -320) < 30) {
        const mn = this.missions.find((it) => it.id === 'm_timed_north');
        if (mn && !mn.completed && (mn.timeLeftSec ?? 1) > 0) {
          this.advanceMission('m_timed_north', 1);
        }
      }
      if (
        (Math.abs(this.playerPos.x) < 7 && Math.abs(this.playerPos.z - -70) < 14 && this.playerPos.y > 3.2) ||
        (Math.abs(this.playerPos.z + 105) < 7 && this.playerPos.x > 125 && this.playerPos.x < 165 && this.playerPos.y > 3.2) ||
        (Math.abs(this.playerPos.x) < 7 && this.playerPos.z > 140 && this.playerPos.z < 330 && this.playerPos.y > 4.0)
      ) {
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

    if (this.sittingBench) {
      prompt = 'Sedang Duduk di Bangku Taman Sakura · Tekan E atau Jalan untuk Berdiri';
      actionType = 'park_bench';
      this.hudState.nearbyPrompt = prompt;
      this.hudState.nearbyActionType = actionType;
      this.hudState.canEnterVehicle = false;
      this.hudState.canFish = false;
      return;
    }

    if (this.ridingDriverUid) {
      const occ = this.hudState.passengerCount ?? 1;
      const maxP = this.hudState.maxPassengers ?? 3;
      prompt = `Bonceng ${this.ridingDriverName} (${this.hudState.activeVehicleName} · ${occ + 1}/${maxP + 1}) · Tekan E untuk Turun`;
      actionType = 'vehicle';
      this.hudState.nearbyPrompt = prompt;
      this.hudState.nearbyActionType = actionType;
      this.hudState.canEnterVehicle = true;
      this.hudState.canFish = false;
      return;
    }

    if (this.inTrain) {
      prompt = 'Sedang Naik Kereta Wisata · Tekan E untuk Turun';
      actionType = 'train_ride';
      this.hudState.nearbyPrompt = prompt;
      this.hudState.nearbyActionType = actionType;
      this.hudState.canEnterVehicle = false;
      this.hudState.canFish = false;
      return;
    }

    if (this.inExpressTrain) {
      prompt = 'Sedang Naik Kereta Cepat Metropolitan · Tekan E untuk Turun';
      actionType = 'express_train_ride';
      this.hudState.nearbyPrompt = prompt;
      this.hudState.nearbyActionType = actionType;
      this.hudState.canEnterVehicle = false;
      this.hudState.canFish = false;
      return;
    }

    if (this.inCableCar) {
      prompt = 'Sedang Naik Monorel / KRL Gantung · Tekan E untuk Turun';
      actionType = 'cable_car_ride';
      this.hudState.nearbyPrompt = prompt;
      this.hudState.nearbyActionType = actionType;
      this.hudState.canEnterVehicle = false;
      this.hudState.canFish = false;
      return;
    }

    if (this.inFerrisWheel || this.activeParkRide) {
      const rideLabelMap: Record<string, string> = {
        ferris_wheel: 'Bianglala Raksasa',
        carousel: 'Komidi Putar',
        swing: 'Ayunan Taman',
        pirate_ship: 'Kapal Kora-Kora',
        giant_slide: 'Perosotan Raksasa Berliku',
        halfpipe: 'Lintasan Half-Pipe Leter U',
      };
      const rName = rideLabelMap[this.activeParkRide || 'ferris_wheel'] || 'Wahana Bermain';
      prompt =
        this.activeParkRide === 'halfpipe'
          ? 'Main Half-Pipe Leter U · (W) Pompa · (Space) Trik Udara · (E) Turun'
          : `Sedang Naik ${rName} · Tekan E untuk Turun`;
      actionType = this.activeParkRide || 'ferris_wheel';
      this.hudState.nearbyPrompt = prompt;
      this.hudState.nearbyActionType = actionType;
      this.hudState.canEnterVehicle = false;
      this.hudState.canFish = false;
      return;
    }

    // Check active Courier / Driver / House Service pickup or dropoff target first
    if (this.activeCourierJob && !this.activeServiceTask) {
      const job = this.activeCourierJob;
      const isService = job.jobKind === 'clean_house' || job.jobKind === 'repair_house';
      const target = job.pickedUp ? job.dropoffPos : job.pickupPos;
      if (Math.hypot(this.playerPos.x - target.x, this.playerPos.z - target.z) <= 13) {
        if (isService) {
          prompt =
            job.jobKind === 'clean_house'
              ? `Tekan (E) Bersihkan Rumah (${job.pickupLabel}) (+${job.reward}$T)`
              : `Tekan (E) Perbaiki Rumah (${job.pickupLabel}) (+${job.reward}$T)`;
          actionType = 'service';
        } else if (job.pickedUp) {
          prompt = `Tekan (E) Serahkan Pesanan ke ${job.dropoffLabel} (+${job.reward}$T)`;
          actionType = 'courier';
        } else if (job.jobKind === 'food_shop') {
          const hasTag =
            job.requiredItemTag &&
            Array.isArray(this.saveData.purchasedShopTags) &&
            this.saveData.purchasedShopTags.includes(job.requiredItemTag);
          prompt = hasTag
            ? `Tekan (E) Siapkan ${job.requiredItemName} dari Tas`
            : `Masuk Kedai & Beli ${job.requiredItemName} (Bebas kedai mana saja!)`;
          actionType = 'courier';
        } else if (job.jobKind === 'fresh_fish') {
          const hasFish = this.saveData.inventory.some((f) => f.rarity === job.requiredFishRarity);
          prompt = hasFish
            ? `Tekan (E) Kemas ${job.requiredFishName} untuk Diantar`
            : `Pancing atau Beli ${job.requiredFishName} di Pasar Ikan (E)`;
          actionType = 'courier';
        } else {
          prompt = `Tekan (E) Ambil Muatan di ${job.pickupLabel}`;
          actionType = 'courier';
        }
      }
    }

    if (!prompt && !this.activeVehicle) {
      const nearBed = this.findNearbyBed(this.playerPos.x, this.playerPos.z);
      if (nearBed) {
        const h = this.hudState.timeOfDay;
        const isNightNow = h >= 18.0 || h < 6.0;
        prompt = isNightNow
          ? `Tempat Tidur (${nearBed.name}) - Tekan (E) Tidur -> Langsung Pagi (06:30)`
          : `Tempat Tidur (${nearBed.name}) - Bisa dipakai tidur saat malam (18:00 - 06:00)`;
        actionType = 'bed';
      }
    }

    if (!prompt && !this.activeVehicle) {
      const rw = this.world.railway;
      if (Math.hypot(this.playerPos.x - rw.trainX, this.playerPos.z - rw.trainZ) < 16) {
        prompt = 'Kereta Wisata - Tekan (E) untuk Naik Kereta';
        actionType = 'train_station';
      } else {
        const exRw = this.world.expressRailway;
        if (
          Math.hypot(this.playerPos.x - exRw.trainX, this.playerPos.z - exRw.trainZ) < 18 &&
          Math.abs(this.playerPos.y - exRw.trainY) < 4.0
        ) {
          prompt = 'Kereta Cepat Metropolitan - Tekan (E) untuk Naik';
          actionType = 'express_train_station';
        }
      }
    }

    if (!prompt) {
      const zone = this.findNearestZone(this.playerPos.x, this.playerPos.z);
      if (zone && !(this.activeVehicle && zone.type === 'park_bench')) {
        if (zone.type === 'bed') {
          const h = this.hudState.timeOfDay;
          const isNightNow = h >= 18.0 || h < 6.0;
          prompt = isNightNow
            ? zone.label
            : 'Tempat Tidur - Bisa dipakai tidur saat malam (18:00 - 06:00) agar langsung pagi';
        } else {
          prompt = zone.label;
        }
        actionType = zone.type;
        if (zone.type === 'fishing') canFish = true;
      }
    }

    if (!this.activeVehicle) {
      const localCityId = this.activePersonalCity?.cityId || '';
      let nearestRemoteHost: { actor: RemotePlayerActor; dist: number; maxP: number; occ: number } | null = null;
      for (const actor of this.remotePlayers.values()) {
        const sameWorld =
          actor.worldMode === this.worldMode &&
          (this.worldMode === 'adventure_city' || actor.cityId === localCityId);
        if (!sameWorld || !actor.vehicleType || !actor.vehicleMesh || actor.passengerOfUid) continue;
        const maxP = getVehicleMaxPassengers(actor.vehicleType);
        if (maxP <= 0) continue;
        const d = Math.hypot(actor.currentPos.x - this.playerPos.x, actor.currentPos.z - this.playerPos.z);
        if (d < 6.5 && (!nearestRemoteHost || d < nearestRemoteHost.dist)) {
          nearestRemoteHost = {
            actor,
            dist: d,
            maxP,
            occ: this.getPassengerSeatsOnDriver(actor.uid, maxP).count,
          };
        }
      }
      if (nearestRemoteHost) {
        canEnter = true;
        if (!prompt) {
          const vName = VEHICLE_SPECS[nearestRemoteHost.actor.vehicleType!]?.name || nearestRemoteHost.actor.vehicleType!;
          prompt =
            nearestRemoteHost.occ >= nearestRemoteHost.maxP
              ? `${vName} (${nearestRemoteHost.actor.displayName}) Penuh (${nearestRemoteHost.occ + 1}/${nearestRemoteHost.maxP + 1})`
              : `Tekan INTERAKSI (E) untuk Bonceng ${nearestRemoteHost.actor.displayName} (${vName} · ${nearestRemoteHost.occ + 1}/${nearestRemoteHost.maxP + 1})`;
          actionType = 'vehicle';
        }
      }

      const nearLandCar = this.findNearestVehicle(this.playerPos.x, this.playerPos.z, 5.2);
      const nearWaterCraft =
        nearLandCar && (nearLandCar.type === 'boat' || nearLandCar.type === 'jetski')
          ? nearLandCar
          : (() => {
              const cand = this.findNearestVehicle(this.playerPos.x, this.playerPos.z, 6.4);
              return cand && (cand.type === 'boat' || cand.type === 'jetski') ? cand : null;
            })();
      const car = nearLandCar || nearWaterCraft;
      if (car) {
        canEnter = true;
        if (!prompt || (actionType === 'fishing' && (car.type === 'boat' || car.type === 'jetski'))) {
          const spec = VEHICLE_SPECS[car.type];
          const needsPurchase = car.type === 'helicopter' && spec.price > 0 && !this.saveData.ownedVehicles.includes(car.type);
          const maxP = getVehicleMaxPassengers(car.type);
          const isOpenPassengerRide = this.isOpenPassengerRideVehicle(car.type);
          if (needsPurchase) {
            prompt = `Tekan INTERAKSI (E) untuk Beli & Naik ${car.name} (${spec.price}$T)`;
          } else if (car.hasOpenCabin && car.hasNpcRider && isOpenPassengerRide) {
            prompt = `Tekan INTERAKSI (E) untuk Bonceng ${car.name} (Supir Asli Tetap Ada)`;
          } else if (car.hasOpenCabin) {
            prompt = maxP > 0
              ? `Tekan INTERAKSI (E) untuk Naik ${car.name} (Supir + ${maxP} Bonceng)`
              : `Tekan INTERAKSI (E) untuk Naik ${car.name}`;
          } else {
            prompt = maxP > 0
              ? `Tekan INTERAKSI (E) untuk Mengemudi ${car.name} (Supir + ${maxP} Bonceng)`
              : `Tekan INTERAKSI (E) untuk Mengemudi ${car.name}`;
          }
          actionType = 'vehicle';
        }
      }
      if (!canFish && this.findFishingSpot(this.playerPos.x, this.playerPos.z)) {
        canFish = true;
      }
    } else {
      canEnter = true;
      if (this.activeVehicle.type === 'boat') {
        canFish = true;
      }
    }

    this.hudState.nearbyPrompt = prompt;
    this.hudState.nearbyActionType = actionType;
    this.hudState.canEnterVehicle = canEnter;
    this.hudState.canFish = canFish;

    // Keep top 3 closest interactive options synchronized for the (E) multi-option dropdown
    if (
      this.sittingBench ||
      this.inTrain ||
      this.inExpressTrain ||
      this.inCableCar ||
      this.inFerrisWheel ||
      this.activeParkRide ||
      this.hudState.fishingState !== 'idle' ||
      this.hudState.activeModal !== 'none'
    ) {
      this.cachedNearbyActions = [];
      this.hudState.nearbyInteractions = [];
      this.hudState.interactionMenuOpen = false;
    } else {
      const nearby = this.collectNearbyInteractions();
      this.cachedNearbyActions = nearby;
      this.hudState.nearbyInteractions = nearby.map(({ id, label, kind, distance }) => ({ id, label, kind, distance }));
      if (nearby.length <= 1 && this.hudState.interactionMenuOpen) {
        this.hudState.interactionMenuOpen = false;
      }
    }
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

      // Skip simulation & GPU rendering while browser tab is hidden to save battery & CPU
      if (document.hidden) {
        this.clock.getDelta();
        this.frameId = requestAnimationFrame(tick);
        return;
      }

      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const elapsed = this.clock.getElapsedTime();

      // Adaptive performance guard: smoothly dial down DPR/shadow cadence on slow GPUs so game stays lag-free
      if (!this.isSoftwareGl && this.hudState.started && !this.hudState.paused && rawDt < 0.25) {
        this.avgFrameMs = this.avgFrameMs * 0.90 + rawDt * 1000 * 0.10;
        this.perfAdjustTimer += dt;
        if (this.perfAdjustTimer >= 1.2) {
          this.perfAdjustTimer = 0;
          const minShadowInterval =
            this.isMobileDevice || this.saveData.settings.graphicsQuality !== 'high' ? 3 : 2;
          const minAdaptiveDpr = this.isMobileDevice ? 0.72 : 0.85;
          const maxShadowInterval = this.isMobileDevice ? 5 : 4;
          if (this.avgFrameMs > 25 && this.currentPixelRatio > minAdaptiveDpr) {
            this.currentPixelRatio = Math.max(minAdaptiveDpr, Number((this.currentPixelRatio - 0.12).toFixed(2)));
            this.renderer.setPixelRatio(this.currentPixelRatio);
            this.shadowUpdateInterval = Math.min(maxShadowInterval, this.shadowUpdateInterval + 1);
          } else if (this.avgFrameMs < 18 && this.shadowUpdateInterval > minShadowInterval) {
            this.shadowUpdateInterval -= 1;
          }
        }
      }

      if (this.hudState.started && !this.hudState.paused) {
        this.syncInputFromKeyboard();
        if (this.speedBoostTimer > 0) {
          this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
        }
        if (this.staminaShieldTimer > 0) {
          this.staminaShieldTimer = Math.max(0, this.staminaShieldTimer - dt);
          this.saveData.staminaShieldTimer = Math.ceil(this.staminaShieldTimer);
        }
        if (this.turboBoostTimer > 0) {
          this.turboBoostTimer = Math.max(0, this.turboBoostTimer - dt);
          this.saveData.turboBoostTimer = Math.ceil(this.turboBoostTimer);
        }
        if (this.activeServiceTask && this.sleepTimer <= 0) {
          const mult = this.turboBoostTimer > 0 ? 2.0 : this.stamina >= 80 ? 1.25 : 1.0;
          this.activeServiceTask.speedMult = mult;
          this.activeServiceTask.progress = Math.min(
            1,
            this.activeServiceTask.progress + (dt * mult) / Math.max(1, this.activeServiceTask.durationSec)
          );
          this.hudState.activeServiceTask = { ...this.activeServiceTask };
          if (this.activeServiceTask.progress >= 1) {
            this.completeActiveServiceTask();
          }
        }
        if (this.sleepTimer <= 0) {
          // Tick timed story mission countdown
          if (this.saveData.missionsActive) {
            const am = this.hudState.activeMission?.id
              ? this.missions.find((m) => m.id === this.hudState.activeMission!.id)
              : this.getFirstIncompleteMission();
            if (am && !am.completed && am.timeLimitSec) {
              const prevLeft = am.timeLeftSec ?? am.timeLimitSec;
              const nextLeft = Math.max(0, prevLeft - dt);
              am.timeLeftSec = nextLeft;
              if (nextLeft <= 0 && prevLeft > 0 && this.timedStoryNotifiedId !== am.id) {
                this.timedStoryNotifiedId = am.id;
                this.showNotification(`⏱️ Waktu habis untuk ${am.title}! Buka Tugas & Job untuk mengulang.`);
              }
            }
          }
          // Tick repeatable Timed Rush Mission
          if (this.timedRushMission && this.timedRushMission.status === 'active') {
            this.timedRushMission.timeLeftSec = Math.max(0, this.timedRushMission.timeLeftSec - dt);
            const distRush = Math.hypot(
              this.playerPos.x - this.timedRushMission.targetPos.x,
              this.playerPos.z - this.timedRushMission.targetPos.z
            );
            if (distRush <= 24) {
              const r = this.timedRushMission.reward;
              const dest = this.timedRushMission.destinationName;
              this.timedRushMission.status = 'completed';
              this.saveData.money += r;
              this.hudState.money = this.saveData.money;
              this.syncVaultInBackground({ action: 'claim_timed_mission', amount: r });
              this.gainXp(35);
              this.persistProgress(true);
              soundSystem.playMissionComplete();
              this.showNotification(`🏆 Misi Kilat Berhasil ke ${dest}! Hadiah +${r}$T!`);
            } else if (this.timedRushMission.timeLeftSec <= 0) {
              this.timedRushMission.status = 'expired';
              this.showNotification(`⏱️ Waktu Misi Kilat ke ${this.timedRushMission.destinationName} habis!`);
            }
            this.hudState.timedRushMission = { ...this.timedRushMission };
          }
        }
        if (this.sleepTimer > 0) {
          this.sleepTimer -= dt;
          if (this.sleepTimer <= 0) {
            this.sleepTimer = 0;
            const prevHour = this.hudState.timeOfDay;
            const hoursSlept = (6.5 - prevHour + 24) % 24;
            this.consumeStaminaHours(hoursSlept);
            this.hudState.timeOfDay = 6.5;
            this.hudState.sleepingOverlay = false;
            soundSystem.playWakeUpChime();
            this.showNotification('Tidur nyenyak! Matahari sudah terbit — Selamat pagi (06:30)!');
            this.emitHUD();
          }
        }
        if (
          !this.ridingDriverUid &&
          !this.inTrain &&
          !this.inExpressTrain &&
          !this.inCableCar &&
          !this.inFerrisWheel &&
          !this.activeParkRide &&
          !this.activeServiceTask &&
          this.sleepTimer <= 0 &&
          !this.hudState.loginPromptOpen &&
          this.hudState.activeModal !== 'character' &&
          this.hudState.activeModal !== 'retail_shop' &&
          this.hudState.activeModal !== 'elevator' &&
          this.hudState.activeModal !== 'bus_transport' &&
          this.hudState.activeModal !== 'fish_market' &&
          this.hudState.activeModal !== 'tunnel_portal' &&
          this.hudState.activeModal !== 'profile' &&
          this.hudState.activeModal !== 'jobs' &&
          this.hudState.activeModal !== 'properties'
        ) {
          if (this.activeVehicle) {
            this.playerIsMovingNow = false;
            this.updateActiveVehicle(dt);
          } else {
            this.updatePlayer(dt);
          }

          // Unauthenticated guest: allow walking up to 1 house block radius from starting stand point, then require login
          if (!this.isAuthenticated && this.authStateResolved) {
            const gDx = this.playerPos.x - this.guestOriginPos.x;
            const gDz = this.playerPos.z - this.guestOriginPos.z;
            const guestDist = Math.hypot(gDx, gDz);
            this.hudState.guestDistanceMeters = Math.round(guestDist);
            if (guestDist >= GUEST_BLOCK_RADIUS) {
              const clampRatio = (GUEST_BLOCK_RADIUS - 0.6) / guestDist;
              const cx = this.guestOriginPos.x + gDx * clampRatio;
              const cz = this.guestOriginPos.z + gDz * clampRatio;
              const cy = this.getActiveGroundHeight(cx, cz, this.playerPos.y);
              this.playerPos.set(cx, cy, cz);
              if (this.activeVehicle) {
                this.activeVehicle.speed = 0;
                this.activeVehicle.group.position.set(cx, cy, cz);
              } else {
                this.playerRig.root.position.copy(this.playerPos);
              }
              this.playerIsMovingNow = false;
              this.hudState.loginPromptOpen = true;
              soundSystem.playRailwayBell();
              this.emitHUD();
            }
          } else if (this.isAuthenticated && this.authUidForPos) {
            // Logged-in user: whenever player stops after moving >= 3 building blocks, save position to localStorage
            const inTransientRide =
              this.inTrain ||
              this.inExpressTrain ||
              this.inCableCar ||
              this.inFerrisWheel ||
              !!this.activeParkRide ||
              !!this.ridingDriverUid;
            const isWaterSpot =
              this.worldMode === 'adventure_city' &&
              getWaterSurfaceAndDepth(this.playerPos.x, this.playerPos.z).inWater;
            const isStoppedOnFoot = !this.activeVehicle && !this.playerIsMovingNow && this.isGrounded;
            const isStoppedInVeh =
              !!this.activeVehicle &&
              Math.abs(this.activeVehicle.speed) < 0.45 &&
              Math.abs(this.effectiveForward) < 0.05;
            if (!inTransientRide && !isWaterSpot && (isStoppedOnFoot || isStoppedInVeh)) {
              this.playerIdleStopTimer += dt;
              const movedSinceSave = Math.hypot(
                this.playerPos.x - this.lastSavedPosTrack.x,
                this.playerPos.z - this.lastSavedPosTrack.z
              );
              if (movedSinceSave >= SAVE_POS_BLOCK_DISTANCE && this.playerIdleStopTimer >= 0.25) {
                this.playerIdleStopTimer = 0;
                this.saveLastPositionNow(true);
              }
            } else {
              this.playerIdleStopTimer = 0;
            }
          }
        } else {
          this.playerIsMovingNow = false;
          // Allow turning head left/right & tilting up/down with A/D/W/S or joystick while riding Ferris wheel / park rides / train / cable car
          if (
            (this.inFerrisWheel ||
              (this.activeParkRide && this.activeParkRide !== 'halfpipe') ||
              ((this.inTrain || this.inExpressTrain || this.inCableCar) && this.hideCharacter)) &&
            this.hudState.activeModal === 'none'
          ) {
            if (Math.abs(this.effectiveRight) > 0.04) {
              this.camYaw -= this.effectiveRight * dt * 1.65;
            }
            if (Math.abs(this.effectiveForward) > 0.04) {
              this.camPitch = THREE.MathUtils.clamp(this.camPitch - this.effectiveForward * dt * 1.05, -0.72, 0.85);
            }
          }
        }

        // Drive modular character animations, face blinking/emotions, living accessories & 5-second auto idle poses
        if (this.hudState.activeModal !== 'character' && this.playerRig) {
          const isFishingActive =
            this.hudState.fishingState === 'waiting' ||
            this.hudState.fishingState === 'biting' ||
            this.hudState.fishingState === 'caught';
          const isInAnyRide =
            !!this.activeVehicle ||
            !!this.ridingDriverUid ||
            this.inTrain ||
            this.inExpressTrain ||
            this.inCableCar ||
            this.inFerrisWheel ||
            !!this.activeParkRide;
          this.playerRig.controller.update(dt, elapsed, {
            isMoving: this.playerIsMovingNow && !isInAnyRide && !this.sittingBench && !isFishingActive,
            isSprinting: this.effectiveSprint,
            isGrounded: this.isGrounded,
            velY: this.playerVelY,
            isSitting: !!this.sittingBench,
            isSleeping: this.sleepTimer > 0,
            isCarrying: this.saveData.hasDeliveryPackage || !!this.activeCourierJob?.pickedUp,
            isInVehicle: isInAnyRide,
            isFishing: isFishingActive,
            speedRatio: this.playerIsMovingNow ? (this.effectiveSprint ? 1 : 0.55) : 0,
            inStudio: false,
          });
          if (this.inTrain || this.inExpressTrain || this.inCableCar) {
            poseVehicleCharacterRig(this.playerRig, 'car_seat');
          }
        }

        if (this.worldMode === 'adventure_city') {
          // Infinite Minecraft-style Chunk Streaming around player (or riding train/cable car)
          this.world.chunkManager.update(this.playerPos.x, this.playerPos.z);
          this.updateAbandonedVehicles(dt);
          this.updateTrafficLights(dt);
          this.updateRailway(dt);
          this.updateExpressRailway(dt);
          this.updateCableCar(dt);
          this.updateNPCs(dt);
          this.updateWildlifeAndRides(dt, elapsed);
          this.updateSakuraAndCampfires(dt, elapsed);
        }

        this.updateCamera(dt);
        this.updateRemotePlayersFrame(dt);
        this.updateDayNightAndWater(dt, elapsed);
        this.updateWeather(dt, elapsed);
        this.checkLocationMissionsAndPrompts(dt);
        this.checkDarkValleyTunnelTrigger(dt);

        // Broadcast local player coordinates/state to real-time multiplayer server (instant edge + 75-100ms stream)
        if (this.onPresenceTick) {
          const movingNow = this.playerIsMovingNow || Boolean(this.activeVehicle && Math.abs(this.activeVehicle.speed) > 0.35);
          const motionChanged = movingNow !== this.prevPresenceMoving;
          this.prevPresenceMoving = movingNow;
          this.presenceTickTimer += dt;
          const presenceInterval = this.activeVehicle || this.ridingDriverUid ? 0.075 : 0.1;
          if (motionChanged || this.presenceTickTimer >= presenceInterval) {
            this.presenceTickTimer = 0;
            this.onPresenceTick(this.getLocalPresenceSnapshot());
          }
        }

        // Periodic safe-position snapshot every 12s so returning players resume where they left off
        this.safePosSyncTimer += dt;
        if (this.safePosSyncTimer >= 12) {
          this.safePosSyncTimer = 0;
          this.persistProgress(false);
        }

        // Throttle React HUD & minimap sync to ~10 Hz for responsive heading-up minimap rotation
        this.hudSyncTimer += dt;
        if (this.hudSyncTimer >= 0.1) {
          this.hudSyncTimer = 0;
          this.hudState.stamina = Math.round(this.stamina);
          this.hudState.speedBoostTimer = Math.ceil(this.speedBoostTimer);
          this.hudState.staminaShieldTimer = Math.ceil(this.staminaShieldTimer);
          this.hudState.turboBoostTimer = Math.ceil(this.turboBoostTimer);
          this.hudState.propertyRentCooldownSec = Math.max(
            0,
            Math.ceil((45_000 - (Date.now() - this.propertyRentLastAtMs)) / 1000)
          );
          const curActiveMission = this.hudState.activeMission?.id
            ? this.missions.find((m) => m.id === this.hudState.activeMission!.id)
            : null;
          this.hudState.activeMissionTimeLeft =
            curActiveMission && !curActiveMission.completed && curActiveMission.timeLimitSec
              ? Math.ceil(curActiveMission.timeLeftSec ?? curActiveMission.timeLimitSec)
              : null;
          if (!this.inTrain && !this.inExpressTrain && !this.inCableCar && !this.ridingDriverUid) {
            this.hudState.speedKmh = this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6) : 0;
          }
          if (this.activeVehicle) {
            this.hudState.fuel = Math.round(this.activeVehicle.fuel);
            this.hudState.vehicleHealth = Math.round(this.activeVehicle.health);
            const maxP = getVehicleMaxPassengers(this.activeVehicle.type);
            this.hudState.maxPassengers = maxP;
            this.hudState.passengerCount =
              maxP > 0 && this.localPlayerUid
                ? this.getPassengerSeatsOnDriver(this.localPlayerUid, maxP).count
                : 0;
          }
          if (this.worldMode === 'personal_city') {
            this.hudState.currentCityCode = 'KP';
            this.hudState.currentCityName = this.activePersonalCity?.name || 'Kota Pribadi';
          } else {
            const cityInfo = getCityInfoAt(this.playerPos.x, this.playerPos.z);
            this.hudState.currentCityCode = cityInfo.code;
            this.hudState.currentCityName = cityInfo.name === 'Kota Utama' ? 'Adventure City' : cityInfo.name;
            this.hudState.busDestinations = this.world.getAllActiveBusStops();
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
          this.hudState.expressTrainPos = {
            x: Number(this.world.expressRailway.trainX.toFixed(1)),
            z: Number(this.world.expressRailway.trainZ.toFixed(1)),
          };
          this.hudState.cableCarPos = {
            x: Number(this.world.cableCar.leadX.toFixed(1)),
            z: Number(this.world.cableCar.leadZ.toFixed(1)),
          };
          if (this.hudState.activeModal !== 'character' && this.playerRig) {
            this.hudState.characterIdlePose = this.playerRig.controller.getActiveIdlePose();
          }
          this.emitHUD();
        }
      } else if (!this.hudState.started) {
        // Lightweight idle login/menu preview (~24 fps): skip NPCs, traffic, railway, weather, sakura & shadow passes
        this.menuRenderAccum += rawDt;
        if (this.menuRenderAccum < 0.042) {
          this.frameId = requestAnimationFrame(tick);
          return;
        }
        const menuDt = Math.min(this.menuRenderAccum, 0.08);
        this.menuRenderAccum = 0;
        this.world.chunkManager.update(this.playerPos.x, this.playerPos.z);
        this.camYaw += menuDt * 0.14;
        this.updateCamera(menuDt);
        this.updateDayNightAndWater(menuDt, elapsed);
        if (this.playerRig) {
          this.playerRig.controller.update(menuDt, elapsed, {
            isMoving: false,
            isSprinting: false,
            isGrounded: true,
            velY: 0,
            isSitting: false,
            isSleeping: false,
            isCarrying: false,
            isInVehicle: false,
            isFishing: false,
            speedRatio: 0,
            inStudio: false,
          });
        }
      }

      if (this.hudState.activeModal === 'character') {
        // caract2 CharacterCreatorStudio renders its own Viewport3D canvas; pause world WebGL render while open.
      } else {
        // Throttled shadow map refresh halves GPU shadow pass load on mobile & busy cities
        if (this.hudState.started && !this.hudState.paused && this.renderer.shadowMap.enabled) {
          this.shadowFrameCounter++;
          if (this.shadowFrameCounter >= this.shadowUpdateInterval) {
            this.shadowFrameCounter = 0;
            this.renderer.shadowMap.needsUpdate = true;
          }
        }
        this.renderer.render(this.scene, this.camera);
      }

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
    soundSystem.stopHelicopterRotor();
    soundSystem.stopRainAmbience();
    this.rainLines?.geometry.dispose();
    this.rainMat?.dispose();
    this.lightningBoltLine?.geometry.dispose();
    this.lightningBoltMat?.dispose();
    this.snowPoints?.geometry.dispose();
    this.snowMat?.dispose();
    this.snowSpriteTex?.dispose();
    this.sakuraPoints?.geometry.dispose();
    this.sakuraMat?.dispose();
    this.sakuraSpriteTex?.dispose();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    this.unsubCustomHeads?.();
    this.unsubCustomHairs?.();
    this.studioControls?.dispose();
    if (this.studioRig) {
      disposeWorldPlayerRig(this.studioRig);
      this.studioRig = null;
    }
    for (const actor of this.remotePlayers.values()) {
      this.disposeRemotePlayerActor(actor);
    }
    this.remotePlayers.clear();
    if (this.localLabelSprite) {
      this.scene.remove(this.localLabelSprite);
      this.localLabelTex?.dispose();
      this.localLabelSprite.material.dispose();
      this.localLabelSprite = null;
      this.localLabelTex = null;
      this.localLabelCtx = null;
      this.localLabelCanvas = null;
    }
    for (const dp of this.dropoffPassengers) {
      this.adventureRoot.remove(dp.rig.root);
      disposeCharacterRig(dp.rig);
    }
    this.dropoffPassengers = [];
    if (this.playerRig) {
      disposeWorldPlayerRig(this.playerRig);
    }
    this.fishingVisuals?.dispose();
    this.cockpitSystem?.dispose();
    if (this.renderer) {
      this.renderer.dispose();
    }
  }
}
