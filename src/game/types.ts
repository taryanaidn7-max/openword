import * as THREE from 'three';
import type { AnimationId, CharacterConfig } from '../types/character';

export type VehicleType =
  | 'sedan'
  | 'terios'
  | 'sport'
  | 'suv'
  | 'pickup'
  | 'boxtruck'
  | 'cub'
  | 'scooter'
  | 'street_naked'
  | 'motorbike'
  | 'motorsport'
  | 'bicycle'
  | 'jetski'
  | 'boat'
  | 'ambulance'
  | 'firetruck'
  | 'police'
  | 'bus'
  | 'citybus'
  | 'helicopter';

export interface ShopItem {
  id: string;
  name: string;
  emoji: string;
  price: number;
  description: string;
  boostType: 'speed' | 'joy' | 'energy';
}

export interface ShopDef {
  id: string;
  name: string;
  subtitle: string;
  accentColor: string;
  items: ShopItem[];
}

export const SHOP_CATALOG: Record<string, ShopDef> = {
  ice_cream: {
    id: 'ice_cream',
    name: 'Kedai Es Krim Gelato Ceria',
    subtitle: 'Es krim dingin segar buatan rumah!',
    accentColor: '#ec4899',
    items: [
      { id: 'ic_choco', name: 'Cone Es Krim Cokelat', emoji: '🍦', price: 8, description: 'Manis lembut bikin semangat!', boostType: 'joy' },
      { id: 'ic_straw', name: 'Sundae Stroberi Segar', emoji: '🍨', price: 12, description: 'Topping buah stroberi & sirup', boostType: 'speed' },
      { id: 'ic_matcha', name: 'Gelato Matcha Premium', emoji: '🍧', price: 15, description: 'Bikin langkah makin cepat & segar!', boostType: 'speed' },
      { id: 'ic_waffle', name: 'Waffle Es Krim Pelangi', emoji: '🧇', price: 18, description: 'Porsi spesial favorit kota', boostType: 'energy' },
    ],
  },
  cafe_bakery: {
    id: 'cafe_bakery',
    name: 'Kafe Kopi Senja & Bakery',
    subtitle: 'Kopi hangat & roti panggang fresh dari oven.',
    accentColor: '#d97706',
    items: [
      { id: 'cf_latte', name: 'Es Kopi Susu Gula Aren', emoji: '🧋', price: 10, description: 'Tambah energi & kecepatan lari!', boostType: 'speed' },
      { id: 'cf_croissant', name: 'Croissant Mentega Hangat', emoji: '🥐', price: 12, description: 'Renyah wangi baru matang', boostType: 'energy' },
      { id: 'cf_donut', name: 'Donat Glaze Cokelat', emoji: '🍩', price: 9, description: 'Cemilan manis teman jalan-jalan', boostType: 'joy' },
      { id: 'cf_cake', name: 'Kue Tart Mini Spesial', emoji: '🍰', price: 16, description: 'Lembut dengan krim vanila', boostType: 'joy' },
    ],
  },
  bakso_noodle: {
    id: 'bakso_noodle',
    name: 'Warung Bakso & Mie Juara',
    subtitle: 'Kuah kaldu gurih hangat sepanjang hari.',
    accentColor: '#ef4444',
    items: [
      { id: 'bk_spesial', name: 'Bakso Urat Komplit', emoji: '🍜', price: 14, description: 'Kenyang mantap, tenaga penuh!', boostType: 'energy' },
      { id: 'bk_mieayam', name: 'Mie Ayam Pangsit', emoji: '🍝', price: 12, description: 'Gurih manis dengan pangsit renyah', boostType: 'energy' },
      { id: 'bk_esteh', name: 'Es Teh Manis Jumbo', emoji: '🧋', price: 6, description: 'Segar penghilang dahaga', boostType: 'speed' },
      { id: 'bk_sate', name: 'Sate Ayam Bumbu Kacang', emoji: '🍢', price: 15, description: 'Bakar arang wangi menggoda', boostType: 'joy' },
    ],
  },
  souvenir_snack: {
    id: 'souvenir_snack',
    name: 'Toko Suvenir & Jajanan Taman',
    subtitle: 'Popcorn, permen kapas & oleh-oleh wahana!',
    accentColor: '#8b5cf6',
    items: [
      { id: 'sv_cotton', name: 'Permen Kapas Awan', emoji: '🍭', price: 8, description: 'Manis lembut khas taman bermain', boostType: 'joy' },
      { id: 'sv_popcorn', name: 'Popcorn Karamel Besar', emoji: '🍿', price: 10, description: 'Teman asyik naik Bianglala!', boostType: 'joy' },
      { id: 'sv_energy', name: 'Minuman Isotonik Turbo', emoji: '⚡', price: 14, description: 'Lari lebih kencang sementara!', boostType: 'speed' },
      { id: 'sv_plush', name: 'Boneka Maskot Mini City', emoji: '🧸', price: 25, description: 'Oleh-oleh lucu edisi terbatas', boostType: 'joy' },
    ],
  },
};

export interface VehicleSpec {
  id: string;
  name: string;
  type: VehicleType;
  maxSpeed: number; // km/h equivalent
  acceleration: number;
  handling: number;
  color: number;
  price: number;
  isWaterVehicle?: boolean;
  isAirVehicle?: boolean;
  tierLabel?: string;
  tierBadgeColor?: string;
}

export type FishSize = 'Kecil' | 'Sedang' | 'Cukup Besar' | 'Besar' | 'Sangat Besar';

export interface FishSizeTierDef {
  size: FishSize;
  multiplier: number;
  minKg: number;
  maxKg: number;
  weight: number; // drop weight probability
  badgeColor: string;
}

export const FISH_SIZE_TIERS: FishSizeTierDef[] = [
  { size: 'Kecil', multiplier: 0.6, minKg: 0.25, maxKg: 0.75, weight: 0.30, badgeColor: '#94a3b8' },
  { size: 'Sedang', multiplier: 1.0, minKg: 0.8, maxKg: 1.6, weight: 0.32, badgeColor: '#38bdf8' },
  { size: 'Cukup Besar', multiplier: 1.5, minKg: 1.7, maxKg: 2.8, weight: 0.20, badgeColor: '#10b981' },
  { size: 'Besar', multiplier: 2.2, minKg: 2.9, maxKg: 4.5, weight: 0.12, badgeColor: '#f59e0b' },
  { size: 'Sangat Besar', multiplier: 3.2, minKg: 4.6, maxKg: 8.5, weight: 0.06, badgeColor: '#f43f5e' },
];

export function getFishSizePrice(basePrice: number, size: FishSize): number {
  const tier = FISH_SIZE_TIERS.find((t) => t.size === size);
  return Math.max(5, Math.round(basePrice * (tier ? tier.multiplier : 1)));
}

export const TRANSIT_FARES = {
  park_ride: 15,
  train: 10,
  cable_car: 12,
  bus: 8,
} as const;

export interface FishItem {
  id: string;
  name: string;
  rarity: 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';
  size?: FishSize;
  price: number;
  color: string;
  weight: number;
}

export interface Mission {
  id: string;
  title: string;
  description: string;
  reward: number;
  completed: boolean;
  progress: number;
  goal: number;
  targetPos?: { x: number; z: number };
}

export type HairStyleId =
  | 'bald'
  | 'short_neat'
  | 'spiky'
  | 'messy'
  | 'curtain'
  | 'side_swept'
  | 'samurai_bun'
  | 'pompadour'
  | 'mohawk'
  | 'bob'
  | 'long_wavy'
  | 'ponytail'
  | 'twin_tails'
  | 'afro'
  | 'cap_forward'
  | 'cap_backward'
  | 'beanie'
  | 'bucket_hat'
  | 'cowboy'
  | 'crown'
  | 'headphones';

export type FaceEmojiId =
  | '😀'
  | '😎'
  | '😁'
  | '🥳'
  | '😜'
  | '🤩'
  | '😇'
  | '😏'
  | '😡'
  | '🥶'
  | '🤠'
  | '🤓'
  | '😴'
  | '🤖'
  | '👾'
  | '🦊'
  | '🐱'
  | '🐶'
  | '😈'
  | '🥺';

export type ShirtPatternId =
  | 'solid'
  | 'stripes_h'
  | 'stripes_v'
  | 'checker'
  | 'hoodie'
  | 'jacket'
  | 'jersey'
  | 'tuxedo'
  | 'camo'
  | 'gradient';

export type BackGraphicId =
  | 'none'
  | '⚡'
  | '🔥'
  | '⭐'
  | '👑'
  | '🐉'
  | '💀'
  | '❤️'
  | '🚀'
  | '🎮'
  | '⚽'
  | '🦋'
  | '🌸'
  | '💎'
  | '🛡️'
  | '🎵'
  | '☀️'
  | '🌙'
  | '88'
  | '99'
  | 'PRO'
  | 'VIP';

export type PantsStyleId = 'jeans' | 'cargo' | 'shorts' | 'sport_stripe' | 'camo' | 'formal';

export type ShoeStyleId = 'sneakers' | 'boots' | 'sport_neon' | 'sandals' | 'loafers' | 'checker_skate';

export interface CharacterAppearance {
  skinColor: number;
  hairStyle: HairStyleId;
  hairColor: number;
  faceEmoji: FaceEmojiId;
  shirtPattern: ShirtPatternId;
  shirtColor: number;
  shirtAccentColor: number;
  backGraphic: BackGraphicId;
  backGraphicColor: number;
  pantsStyle: PantsStyleId;
  pantsColor: number;
  shoeStyle: ShoeStyleId;
  shoeColor: number;
}

export const DEFAULT_CHARACTER_APPEARANCE: CharacterAppearance = {
  skinColor: 0xfcd34d,
  hairStyle: 'cap_forward',
  hairColor: 0xef4444,
  faceEmoji: '😀',
  shirtPattern: 'hoodie',
  shirtColor: 0x2563eb,
  shirtAccentColor: 0xfacc15,
  backGraphic: '⚡',
  backGraphicColor: 0xfacc15,
  pantsStyle: 'jeans',
  pantsColor: 0x1e293b,
  shoeStyle: 'sneakers',
  shoeColor: 0x0f172a,
};

export type AppLanguage = 'id' | 'en';

export type WorldMode = 'adventure_city' | 'personal_city';

export type CityAccessMode = 'public' | 'friends' | 'private';

export interface SafeSpawnPosition {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export type CityObjectCategory = 'residential' | 'commercial' | 'public' | 'infrastructure';

export interface CityBuildObject {
  objectId: string;
  category: CityObjectCategory;
  kind: string;
  x: number;
  z: number;
  rotY: number;
  level: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CityBuildCatalogItem {
  kind: string;
  category: CityObjectCategory;
  nameId: string;
  nameEn: string;
  emoji: string;
  price: number;
  npcBonus: number;
  roadBonus: number;
  rentPerCycle: number;
  maxLevel: number;
}

export const CITY_BUILD_CATALOG: CityBuildCatalogItem[] = [
  { kind: 'house_cozy', category: 'residential', nameId: 'Rumah Minimalis', nameEn: 'Cozy House', emoji: '🏠', price: 150, npcBonus: 2, roadBonus: 0, rentPerCycle: 18, maxLevel: 5 },
  { kind: 'villa_modern', category: 'residential', nameId: 'Villa Modern', nameEn: 'Modern Villa', emoji: '🏡', price: 380, npcBonus: 4, roadBonus: 0, rentPerCycle: 45, maxLevel: 5 },
  { kind: 'shop_mini', category: 'commercial', nameId: 'Minimarket Kota', nameEn: 'Mini Market', emoji: '🏪', price: 260, npcBonus: 3, roadBonus: 0, rentPerCycle: 36, maxLevel: 5 },
  { kind: 'cafe_plaza', category: 'commercial', nameId: 'Kafe Taman', nameEn: 'Garden Cafe', emoji: '☕', price: 320, npcBonus: 3, roadBonus: 0, rentPerCycle: 44, maxLevel: 5 },
  { kind: 'office_tower', category: 'commercial', nameId: 'Menara Kantor', nameEn: 'Office Tower', emoji: '🏢', price: 650, npcBonus: 6, roadBonus: 0, rentPerCycle: 90, maxLevel: 5 },
  { kind: 'park_fountain', category: 'public', nameId: 'Taman Air Mancur', nameEn: 'Fountain Park', emoji: '⛲', price: 180, npcBonus: 2, roadBonus: 0, rentPerCycle: 12, maxLevel: 5 },
  { kind: 'hospital_clinic', category: 'public', nameId: 'Klinik Kesehatan', nameEn: 'Health Clinic', emoji: '🏥', price: 500, npcBonus: 4, roadBonus: 0, rentPerCycle: 30, maxLevel: 5 },
  { kind: 'road_segment', category: 'infrastructure', nameId: 'Jalan Aspal 12m', nameEn: 'Asphalt Road 12m', emoji: '🛣️', price: 60, npcBonus: 0, roadBonus: 1, rentPerCycle: 0, maxLevel: 3 },
  { kind: 'street_lamp', category: 'infrastructure', nameId: 'Lampu Jalan LED', nameEn: 'LED Street Lamp', emoji: '💡', price: 40, npcBonus: 0, roadBonus: 0, rentPerCycle: 0, maxLevel: 3 },
];

export interface PersonalCityMeta {
  cityId: string;
  ownerId: string;
  ownerName: string;
  name: string;
  accessMode: CityAccessMode;
  allowedVisitors: string[];
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  buildingCount: number;
  roadCount: number;
  npcCount: number;
  cityLevel: number;
}

export interface TutorialStepItem {
  id: 'move' | 'drive' | 'work' | 'earn' | 'valley_tunnel' | 'personal_city';
  titleId: string;
  titleEn: string;
  descId: string;
  descEn: string;
  done: boolean;
}

export interface SaveData {
  money: number;
  bankBalance: number;
  level: number;
  xp: number;
  stamina: number;
  tutorialCompleted: boolean;
  tutorialStepsDone: string[];
  lastWorld: WorldMode;
  lastCityId?: string;
  lastSafePos: SafeSpawnPosition;
  personalCityId?: string;
  personalCityObjects?: CityBuildObject[];
  inventory: FishItem[];
  ownedVehicles: VehicleType[];
  completedMissions: string[];
  currentMissionIndex: number;
  totalFishCaught: number;
  hasDeliveryPackage: boolean;
  courierJobActive: boolean;
  missionsActive: boolean;
  character: CharacterAppearance;
  characterConfig: CharacterConfig;
  settings: {
    soundEnabled: boolean;
    musicVolume: number;
    vehicleVolume: number;
    graphicsQuality: 'low' | 'medium' | 'high';
    populationDensity: number;
    timeSpeed: number;
    language: AppLanguage;
  };
}

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  tag?: string;
}

export interface ElevatorFloorDef {
  floorNumber: number;
  label: string;
  y: number;
  spawnX: number;
  spawnZ: number;
  isRooftop?: boolean;
}

export interface ElevatorDef {
  id: string;
  buildingName: string;
  x: number;
  z: number;
  floors: ElevatorFloorDef[];
}

export interface InteractZone {
  id: string;
  label: string;
  type:
    | 'fishing'
    | 'fish_market'
    | 'gas_station'
    | 'workshop'
    | 'car_shop'
    | 'delivery_pickup'
    | 'delivery_dropoff'
    | 'secret_spot'
    | 'train_station'
    | 'cable_car_station'
    | 'courier_pickup'
    | 'courier_dropoff'
    | 'retail_shop'
    | 'bed'
    | 'ferris_wheel'
    | 'carousel'
    | 'swing'
    | 'pirate_ship'
    | 'bus_stop'
    | 'bus_terminal'
    | 'elevator'
    | 'park_bench'
    | 'valley_tunnel';
  shopId?: string;
  elevatorId?: string;
  seatYaw?: number;
  x: number;
  y?: number;
  z: number;
  radius: number;
}

export interface BusStopDestination {
  id: string;
  cityCode: string;
  cityName: string;
  name: string;
  category: 'terminal' | 'danau' | 'wahana' | 'kedai' | 'belanja' | 'stasiun' | 'layanan' | 'taman' | 'kemah';
  x: number;
  z: number;
  busX: number;
  busZ: number;
  busYaw: number;
  isTerminal?: boolean;
}

export interface CourierJob {
  id: string;
  title: string;
  pickupLabel: string;
  dropoffLabel: string;
  pickupPos: { x: number; z: number };
  dropoffPos: { x: number; z: number };
  pickedUp: boolean;
  reward: number;
}

export type CameraMode = 'third_person' | 'far_chase' | 'hood';

export interface NearbyInteractionOption {
  id: string;
  label: string;
  kind: 'bed' | 'elevator' | 'vehicle' | 'zone' | 'train' | 'courier' | 'fishing';
  distance: number;
}

export interface GameHUDState {
  started: boolean;
  paused: boolean;
  money: number;
  stamina: number;
  speedKmh: number;
  fuel: number;
  vehicleHealth: number;
  inVehicle: boolean;
  inBoat: boolean;
  inHelicopter: boolean;
  altitude: number;
  inTrain: boolean;
  trainStationName: string;
  trainSpeedBoost: boolean;
  inCableCar: boolean;
  cableCarStationName: string;
  cableCarSpeedBoost: boolean;
  inFerrisWheel: boolean;
  activeParkRide: 'ferris_wheel' | 'carousel' | 'swing' | 'pirate_ship' | null;
  inBus: boolean;
  currentCityCode: string;
  currentCityName: string;
  busDestinations: BusStopDestination[];
  sleepingOverlay: boolean;
  activeRetailShopId: string | null;
  activeElevator: ElevatorDef | null;
  activeElevatorFloorIdx: number;
  speedBoostTimer: number;
  isPillion: boolean;
  activeVehicleName: string;
  cameraMode: CameraMode;
  hideCharacter: boolean;
  timeOfDay: number; // 0 to 24
  weather: 'clear' | 'rain' | 'snow';
  inSnowRegion: boolean;
  nearbyPrompt: string | null;
  nearbyActionType: string | null;
  nearbyInteractions: NearbyInteractionOption[];
  interactionMenuOpen: boolean;
  canEnterVehicle: boolean;
  canFish: boolean;
  fishingState: 'idle' | 'casting' | 'waiting' | 'biting' | 'caught';
  lastCaughtFish: FishItem | null;
  inventory: FishItem[];
  missions: Mission[];
  activeMission: Mission | null;
  missionsActive: boolean;
  courierJobActive: boolean;
  activeCourierJob: CourierJob | null;
  notification: string | null;
  hasDeliveryPackage: boolean;
  playerPos: { x: number; z: number; rot: number };
  trainPos: { x: number; z: number };
  cableCarPos: { x: number; z: number };
  trainWarning: boolean;
  ownedVehicles: VehicleType[];
  character: CharacterAppearance;
  characterConfig: CharacterConfig;
  characterActiveAnim: AnimationId;
  characterIdlePose: string;
  characterTriangles: number;
  characterMaterials: number;
  activeModal:
    | 'none'
    | 'map'
    | 'inventory'
    | 'fish_market'
    | 'shop'
    | 'retail_shop'
    | 'elevator'
    | 'bus_transport'
    | 'settings'
    | 'controls'
    | 'character'
    | 'profile'
    | 'tunnel_portal';
  dockCollapsed: boolean;
  language: AppLanguage;
  worldMode: WorldMode;
  activePersonalCity: PersonalCityMeta | null;
  personalCityObjects: CityBuildObject[];
  vaultProtected: boolean;
  bankBalance: number;
  level: number;
  xp: number;
  xpToNextLevel: number;
  tutorialCompleted: boolean;
  tutorialSteps: TutorialStepItem[];
  webglError: string | null;
}

export const VEHICLE_SPECS: Record<VehicleType, VehicleSpec> = {
  cub: {
    id: 'cub',
    name: 'Motor Cub / Bebek',
    type: 'cub',
    maxSpeed: 84,
    acceleration: 38,
    handling: 4.3,
    color: 0x0e7490,
    price: 90,
    tierLabel: 'TIER 1 - CUB',
    tierBadgeColor: '#0284c7',
  },
  scooter: {
    id: 'scooter',
    name: 'Scooter / Matic VeloCity',
    type: 'scooter',
    maxSpeed: 96,
    acceleration: 42,
    handling: 4.1,
    color: 0xeab308,
    price: 140,
    tierLabel: 'TIER 2 - SCOOTER',
    tierBadgeColor: '#eab308',
  },
  street_naked: {
    id: 'street_naked',
    name: 'Street Naked 400',
    type: 'street_naked',
    maxSpeed: 126,
    acceleration: 47,
    handling: 3.8,
    color: 0xdc2626,
    price: 260,
    tierLabel: 'TIER 3 - STREET',
    tierBadgeColor: '#ef4444',
  },
  motorsport: {
    id: 'motorsport',
    name: 'Motor Sport #04 RR',
    type: 'motorsport',
    maxSpeed: 152,
    acceleration: 55,
    handling: 3.9,
    color: 0x22c55e,
    price: 390,
    tierLabel: 'TIER 4 - SPORT',
    tierBadgeColor: '#22c55e',
  },
  sedan: {
    id: 'sedan',
    name: 'Sedan Civic Cruiser',
    type: 'sedan',
    maxSpeed: 98,
    acceleration: 30,
    handling: 2.6,
    color: 0x2563eb,
    price: 0,
    tierLabel: 'TIER 1 - SEDAN',
    tierBadgeColor: '#0284c7',
  },
  terios: {
    id: 'terios',
    name: 'Terios Crossover SUV',
    type: 'terios',
    maxSpeed: 114,
    acceleration: 34,
    handling: 2.6,
    color: 0xf8fafc,
    price: 230,
    tierLabel: 'TIER 2 - TERIOS',
    tierBadgeColor: '#eab308',
  },
  boxtruck: {
    id: 'boxtruck',
    name: 'Mobil Box Express',
    type: 'boxtruck',
    maxSpeed: 88,
    acceleration: 25,
    handling: 2.1,
    color: 0xeab308,
    price: 280,
    tierLabel: 'TIER 3 - MOBIL BOX',
    tierBadgeColor: '#ef4444',
  },
  citybus: {
    id: 'citybus',
    name: 'Bus Kota Merah',
    type: 'citybus',
    maxSpeed: 90,
    acceleration: 24,
    handling: 2.0,
    color: 0xdc2626,
    price: 360,
    tierLabel: 'TIER 4 - BUS',
    tierBadgeColor: '#22c55e',
  },
  motorbike: {
    id: 'motorbike',
    name: 'StreetPulse 600 Moto',
    type: 'motorbike',
    maxSpeed: 135,
    acceleration: 50,
    handling: 3.7,
    color: 0x06b6d4,
    price: 300,
  },
  sport: {
    id: 'sport',
    name: 'Apex GT Turbo',
    type: 'sport',
    maxSpeed: 150,
    acceleration: 46,
    handling: 3.1,
    color: 0xef4444,
    price: 450,
  },
  suv: {
    id: 'suv',
    name: 'TerraRover 4x4 SUV',
    type: 'suv',
    maxSpeed: 110,
    acceleration: 33,
    handling: 2.4,
    color: 0x10b981,
    price: 250,
  },
  pickup: {
    id: 'pickup',
    name: 'Hauler Pro Pickup',
    type: 'pickup',
    maxSpeed: 96,
    acceleration: 28,
    handling: 2.3,
    color: 0xf59e0b,
    price: 180,
  },
  bicycle: {
    id: 'bicycle',
    name: 'CityCruise Sepeda',
    type: 'bicycle',
    maxSpeed: 58,
    acceleration: 44,
    handling: 4.8,
    color: 0x22c55e,
    price: 0,
  },
  jetski: {
    id: 'jetski',
    name: 'AquaWave Turbo JetSki',
    type: 'jetski',
    maxSpeed: 115,
    acceleration: 52,
    handling: 4.0,
    color: 0x06b6d4,
    price: 220,
    isWaterVehicle: true,
  },
  boat: {
    id: 'boat',
    name: 'Bahari Perahu Mancing',
    type: 'boat',
    maxSpeed: 56,
    acceleration: 34,
    handling: 3.4,
    color: 0xf8fafc,
    price: 0,
    isWaterVehicle: true,
  },
  police: {
    id: 'police',
    name: 'Mobil Polisi Patroli',
    type: 'police',
    maxSpeed: 132,
    acceleration: 42,
    handling: 3.0,
    color: 0x0f172a,
    price: 380,
  },
  ambulance: {
    id: 'ambulance',
    name: 'Ambulan Gawat Darurat',
    type: 'ambulance',
    maxSpeed: 118,
    acceleration: 36,
    handling: 2.5,
    color: 0xf8fafc,
    price: 340,
  },
  firetruck: {
    id: 'firetruck',
    name: 'Mobil Pemadam Kebakaran',
    type: 'firetruck',
    maxSpeed: 102,
    acceleration: 29,
    handling: 2.2,
    color: 0xdc2626,
    price: 420,
  },
  bus: {
    id: 'bus',
    name: 'Bus Kota TransMini',
    type: 'bus',
    maxSpeed: 88,
    acceleration: 24,
    handling: 2.0,
    color: 0x0ea5e9,
    price: 0,
  },
  helicopter: {
    id: 'helicopter',
    name: 'Helikopter Crimson H145',
    type: 'helicopter',
    maxSpeed: 195,
    acceleration: 40,
    handling: 2.35,
    color: 0xb91c1c,
    price: 3500,
    isAirVehicle: true,
    tierLabel: 'VIP · UDARA',
    tierBadgeColor: '#ef4444',
  },
};

export const FISH_CATALOG: Omit<FishItem, 'id' | 'weight'>[] = [
  { name: 'Ikan Kecil (Minnow)', rarity: 'Common', price: 25, color: '#94a3b8' },
  { name: 'Ikan Nila (Tilapia)', rarity: 'Uncommon', price: 50, color: '#38bdf8' },
  { name: 'Ikan Lele (Catfish)', rarity: 'Rare', price: 85, color: '#a855f7' },
  { name: 'Ikan Mas (Golden Carp)', rarity: 'Epic', price: 150, color: '#f59e0b' },
  { name: 'Ikan Langka (Mythic Koi)', rarity: 'Legendary', price: 350, color: '#ef4444' },
];

export const INITIAL_MISSIONS: Mission[] = [
  {
    id: 'm_explore',
    title: '01. Jelajahi Kota',
    description: 'Berjalan atau berlari mengelilingi pusat kota sejauh 45 meter.',
    reward: 100,
    completed: false,
    progress: 0,
    goal: 45,
    targetPos: { x: 0, z: 0 },
  },
  {
    id: 'm_drive',
    title: '02. Temukan & Kendarai Mobil',
    description: 'Dekati kendaraan mana saja di kota dan tekan INTERAKSI (E) untuk mengemudi.',
    reward: 120,
    completed: false,
    progress: 0,
    goal: 1,
    targetPos: { x: -12, z: 12 },
  },
  {
    id: 'm_lake',
    title: '03. Berkendara ke Dermaga Danau',
    description: 'Pergi menuju tepi Danau Biru di bagian Timur kota.',
    reward: 150,
    completed: false,
    progress: 0,
    goal: 1,
    targetPos: { x: 68, z: 22 },
  },
  {
    id: 'm_fish3',
    title: '04. Tangkap 3 Ekor Ikan',
    description: 'Gunakan alat pancing di dermaga danau dan tangkap 3 ikan.',
    reward: 250,
    completed: false,
    progress: 0,
    goal: 3,
    targetPos: { x: 75, z: 22 },
  },
  {
    id: 'm_sell_fish',
    title: '05. Jual Ikan ke Pasar Ikan',
    description: 'Bawa hasil tangkapanmu ke Pasar Ikan di dekat dermaga danau.',
    reward: 200,
    completed: false,
    progress: 0,
    goal: 1,
    targetPos: { x: 58, z: 45 },
  },
  {
    id: 'm_delivery',
    title: '06. Antar Barang Toko ke Bengkel',
    description: 'Ambil paket suku cadang di Minimarket lalu antarkan ke Bengkel Kota.',
    reward: 300,
    completed: false,
    progress: 0,
    goal: 2,
    targetPos: { x: -82, z: -18 },
  },
  {
    id: 'm_gas',
    title: '07. Kunjungi Pom Bensin',
    description: 'Bawa kendaraanmu ke Pom Bensin (Gas Station) dan isi bahan bakar.',
    reward: 180,
    completed: false,
    progress: 0,
    goal: 1,
    targetPos: { x: -58, z: -18 },
  },
  {
    id: 'm_bridge',
    title: '08. Seberangi Jembatan Danau',
    description: 'Kendarai mobil atau berjalan melewati Jembatan layang di atas sungai danau.',
    reward: 220,
    completed: false,
    progress: 0,
    goal: 1,
    targetPos: { x: 60, z: -40 },
  },
  {
    id: 'm_railway',
    title: '09. Lewati Perlintasan Kereta Api',
    description: 'Seberangi rel kereta api di bagian Utara kota dengan aman.',
    reward: 250,
    completed: false,
    progress: 0,
    goal: 1,
    targetPos: { x: 0, z: -70 },
  },
  {
    id: 'm_secret',
    title: '10. Temukan Monumen Rahasia',
    description: 'Temukan Monumen Emas tersembunyi di Bukit Pedesaan Barat Laut.',
    reward: 500,
    completed: false,
    progress: 0,
    goal: 1,
    targetPos: { x: -95, z: -95 },
  },
];
