import * as THREE from 'three';

export type VehicleType = 'sedan' | 'sport' | 'suv' | 'pickup' | 'boxtruck' | 'motorbike' | 'scooter' | 'bicycle' | 'jetski' | 'boat';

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
}

export interface FishItem {
  id: string;
  name: string;
  rarity: 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';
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

export interface SaveData {
  money: number;
  inventory: FishItem[];
  ownedVehicles: VehicleType[];
  completedMissions: string[];
  currentMissionIndex: number;
  totalFishCaught: number;
  hasDeliveryPackage: boolean;
  courierJobActive: boolean;
  missionsActive: boolean;
  character: CharacterAppearance;
  settings: {
    soundEnabled: boolean;
    musicVolume: number;
    graphicsQuality: 'low' | 'medium' | 'high';
    timeSpeed: number;
  };
}

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY?: number;
  tag?: string;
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
    | 'courier_dropoff';
  x: number;
  z: number;
  radius: number;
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

export interface GameHUDState {
  started: boolean;
  paused: boolean;
  money: number;
  speedKmh: number;
  fuel: number;
  vehicleHealth: number;
  inVehicle: boolean;
  inBoat: boolean;
  inTrain: boolean;
  trainStationName: string;
  trainSpeedBoost: boolean;
  inCableCar: boolean;
  cableCarStationName: string;
  cableCarSpeedBoost: boolean;
  isPillion: boolean;
  activeVehicleName: string;
  cameraMode: CameraMode;
  timeOfDay: number; // 0 to 24
  nearbyPrompt: string | null;
  nearbyActionType: string | null;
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
  activeModal: 'none' | 'map' | 'inventory' | 'shop' | 'settings' | 'controls' | 'character';
  dockCollapsed: boolean;
  webglError: string | null;
}

export const VEHICLE_SPECS: Record<VehicleType, VehicleSpec> = {
  sedan: {
    id: 'sedan',
    name: 'Civic Cruiser Sedan',
    type: 'sedan',
    maxSpeed: 98,
    acceleration: 30,
    handling: 2.6,
    color: 0x2563eb,
    price: 0,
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
  boxtruck: {
    id: 'boxtruck',
    name: 'CargoBox Express (Mobil Box)',
    type: 'boxtruck',
    maxSpeed: 88,
    acceleration: 25,
    handling: 2.1,
    color: 0xf8fafc,
    price: 280,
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
  scooter: {
    id: 'scooter',
    name: 'VeloCity 150 Matic',
    type: 'scooter',
    maxSpeed: 92,
    acceleration: 42,
    handling: 4.1,
    color: 0xf97316,
    price: 120,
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
    targetPos: { x: -24, z: -22 },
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
