import * as THREE from 'three';
import type { AnimationId, CharacterConfig } from '../types/character';

export type VehicleType =
  | 'sedan'
  | 'sedan_cabrio'
  | 'terios'
  | 'sport'
  | 'suv'
  | 'jeep_open'
  | 'pickup'
  | 'colt_pickup'
  | 'boxtruck'
  | 'cub'
  | 'scooter'
  | 'motor_roda3'
  | 'street_naked'
  | 'motorbike'
  | 'motorsport'
  | 'bicycle'
  | 'skateboard'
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
  boostType: 'speed' | 'joy' | 'energy' | 'shield' | 'turbo';
  matchTag?: 'donut' | 'coffee' | 'bakso' | 'popcorn' | 'ice_cream' | 'shield' | 'turbo' | 'fertilizer' | 'seeds';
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
    subtitle: 'Es krim dingin segar & donat manis buatan rumah!',
    accentColor: '#ec4899',
    items: [
      { id: 'ic_choco', name: 'Cone Es Krim Cokelat', emoji: '🍦', price: 8, description: 'Manis lembut bikin semangat!', boostType: 'joy', matchTag: 'ice_cream' },
      { id: 'ic_straw', name: 'Sundae Stroberi Segar', emoji: '🍨', price: 12, description: 'Topping buah stroberi & sirup', boostType: 'speed', matchTag: 'ice_cream' },
      { id: 'ic_matcha', name: 'Gelato Matcha Premium', emoji: '🍧', price: 15, description: 'Bikin langkah makin cepat & segar!', boostType: 'speed', matchTag: 'ice_cream' },
      { id: 'ic_waffle', name: 'Waffle Es Krim Pelangi', emoji: '🧇', price: 18, description: 'Porsi spesial favorit kota', boostType: 'energy' },
      { id: 'ic_donut', name: 'Donat Glaze Cokelat', emoji: '🍩', price: 9, description: 'Donat lembut berlapis cokelat manis (Cocok untuk order Donat!)', boostType: 'joy', matchTag: 'donut' },
    ],
  },
  cafe_bakery: {
    id: 'cafe_bakery',
    name: 'Kafe Kopi Senja & Bakery',
    subtitle: 'Kopi hangat, donat & roti panggang fresh dari oven.',
    accentColor: '#d97706',
    items: [
      { id: 'cf_latte', name: 'Es Kopi Susu Gula Aren', emoji: '🧋', price: 10, description: 'Tambah energi & kecepatan lari!', boostType: 'speed', matchTag: 'coffee' },
      { id: 'cf_croissant', name: 'Croissant Mentega Hangat', emoji: '🥐', price: 12, description: 'Renyah wangi baru matang', boostType: 'energy' },
      { id: 'cf_donut', name: 'Donat Glaze Cokelat', emoji: '🍩', price: 9, description: 'Cemilan manis favorit pesanan kurir!', boostType: 'joy', matchTag: 'donut' },
      { id: 'cf_cake', name: 'Kue Tart Mini Spesial', emoji: '🍰', price: 16, description: 'Lembut dengan krim vanila', boostType: 'joy' },
    ],
  },
  bakso_noodle: {
    id: 'bakso_noodle',
    name: 'Warung Bakso & Mie Juara',
    subtitle: 'Kuah kaldu gurih hangat & jajanan manis sepanjang hari.',
    accentColor: '#ef4444',
    items: [
      { id: 'bk_spesial', name: 'Bakso Urat Komplit', emoji: '🍜', price: 14, description: 'Kenyang mantap, tenaga penuh!', boostType: 'energy', matchTag: 'bakso' },
      { id: 'bk_mieayam', name: 'Mie Ayam Pangsit', emoji: '🍝', price: 12, description: 'Gurih manis dengan pangsit renyah', boostType: 'energy', matchTag: 'bakso' },
      { id: 'bk_esteh', name: 'Es Teh Manis Jumbo', emoji: '🧋', price: 6, description: 'Segar penghilang dahaga', boostType: 'speed' },
      { id: 'bk_sate', name: 'Sate Ayam Bumbu Kacang', emoji: '🍢', price: 15, description: 'Bakar arang wangi menggoda', boostType: 'joy' },
      { id: 'bk_donut', name: 'Donat Kampung Gula & Cokelat', emoji: '🍩', price: 9, description: 'Donat empuk hangat (Bisa untuk order Donat!)', boostType: 'joy', matchTag: 'donut' },
    ],
  },
  souvenir_snack: {
    id: 'souvenir_snack',
    name: 'Toko Suvenir & Jajanan Taman',
    subtitle: 'Popcorn, donat, suplemen stamina & oleh-oleh wahana!',
    accentColor: '#8b5cf6',
    items: [
      { id: 'sv_cotton', name: 'Permen Kapas Awan', emoji: '🍭', price: 8, description: 'Manis lembut khas taman bermain', boostType: 'joy' },
      { id: 'sv_popcorn', name: 'Popcorn Karamel Besar', emoji: '🍿', price: 10, description: 'Teman asyik naik Bianglala!', boostType: 'joy', matchTag: 'popcorn' },
      { id: 'sv_energy', name: 'Minuman Isotonik Turbo', emoji: '⚡', price: 14, description: 'Lari & kerja lebih kencang sementara!', boostType: 'speed' },
      { id: 'sv_donut', name: 'Donat Glaze Warna-Warni', emoji: '🍩', price: 9, description: 'Donat taman manis (Cocok untuk order Donat!)', boostType: 'joy', matchTag: 'donut' },
      { id: 'st_shield', name: 'Vitamin Penjaga Stamina', emoji: '🛡️', price: 35, description: 'Menjaga stamina 75% lebih awet selama 3 hari!', boostType: 'shield', matchTag: 'shield' },
      { id: 'st_turbo', name: 'Eliksir Turbo Super (Simpan di Tas)', emoji: '🚀', price: 45, description: '+45% kecepatan jalan, +25% kecepatan kendaraan & 2x jasa lebih cepat!', boostType: 'turbo', matchTag: 'turbo' },
      { id: 'sv_plush', name: 'Boneka Maskot Mini City', emoji: '🧸', price: 25, description: 'Oleh-oleh lucu edisi terbatas', boostType: 'joy' },
    ],
  },
  agri_supply: {
    id: 'agri_supply',
    name: 'Toko Pupuk & Bibit Tani',
    subtitle: 'Pupuk kompos, NPK super & bibit perkebunan siap antar ke kebun!',
    accentColor: '#65a30d',
    items: [
      { id: 'ag_fertilizer', name: 'Karung Pupuk Organik & NPK', emoji: '🧪', price: 14, description: 'Pupuk subur lengkap (Cocok untuk order Pupuk Perkebunan!)', boostType: 'energy', matchTag: 'fertilizer' },
      { id: 'ag_seeds', name: 'Bibit Unggul Sayur & Teh', emoji: '🌱', price: 16, description: 'Bibit tanaman pilihan siap tanam (Cocok untuk order Bibit!)', boostType: 'joy', matchTag: 'seeds' },
      { id: 'ag_tea', name: 'Teh Segar Pegunungan', emoji: '🍵', price: 8, description: 'Minuman hangat penambah stamina pendaki & petani', boostType: 'speed' },
      { id: 'ag_shield', name: 'Jamu Stamina Petani', emoji: '🛡️', price: 35, description: 'Menjaga stamina 75% lebih awet selama 3 hari!', boostType: 'shield', matchTag: 'shield' },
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
  maxPassengers?: number;
  isWaterVehicle?: boolean;
  isAirVehicle?: boolean;
  tierLabel?: string;
  tierBadgeColor?: string;
}

export type FishSize =
  | 'Kecil'
  | 'Sedang'
  | 'Cukup Besar'
  | 'Besar'
  | 'Sangat Besar'
  | 'Jumbo'
  | 'Super Besar';

export interface FishSizeTierDef {
  size: FishSize;
  multiplier: number;
  minKg: number;
  maxKg: number;
  weight: number; // drop weight probability
  badgeColor: string;
  sizeHint?: string;
}

export const FISH_SIZE_TIERS: FishSizeTierDef[] = [
  { size: 'Kecil', multiplier: 0.6, minKg: 0.25, maxKg: 0.75, weight: 0.25, badgeColor: '#94a3b8' },
  { size: 'Sedang', multiplier: 1.0, minKg: 0.8, maxKg: 1.6, weight: 0.27, badgeColor: '#38bdf8' },
  { size: 'Cukup Besar', multiplier: 1.5, minKg: 1.7, maxKg: 2.8, weight: 0.20, badgeColor: '#10b981' },
  { size: 'Besar', multiplier: 2.2, minKg: 2.9, maxKg: 4.5, weight: 0.13, badgeColor: '#f59e0b' },
  { size: 'Sangat Besar', multiplier: 3.2, minKg: 4.6, maxKg: 8.5, weight: 0.085, badgeColor: '#f43f5e' },
  {
    size: 'Jumbo',
    multiplier: 5.5,
    minKg: 9.0,
    maxKg: 18.0,
    weight: 0.05,
    badgeColor: '#a855f7',
    sizeHint: '~½ Orang',
  },
  {
    size: 'Super Besar',
    multiplier: 12.0,
    minKg: 28.0,
    maxKg: 58.0,
    weight: 0.015,
    badgeColor: '#eab308',
    sizeHint: 'Seukuran Orang · Langka',
  },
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
  isPurchased?: boolean;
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
  timeLimitSec?: number;
  timeLeftSec?: number;
  category?: 'story' | 'timed' | 'service' | 'property';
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
  { kind: 'house_small', category: 'residential', nameId: 'Rumah Kecil (1 Lantai)', nameEn: 'Small House (1F)', emoji: '🏘️', price: 450, npcBonus: 2, roadBonus: 0, rentPerCycle: 45, maxLevel: 5 },
  { kind: 'house_medium', category: 'residential', nameId: 'Rumah Sedang (1 Lantai)', nameEn: 'Medium House (1F)', emoji: '🏠', price: 950, npcBonus: 4, roadBonus: 0, rentPerCycle: 102, maxLevel: 5 },
  { kind: 'house_2f', category: 'residential', nameId: 'Rumah Tingkat 2', nameEn: '2-Story House', emoji: '🏡', price: 1800, npcBonus: 6, roadBonus: 0, rentPerCycle: 200, maxLevel: 5 },
  { kind: 'house_3f', category: 'residential', nameId: 'Rumah Tingkat 3', nameEn: '3-Story House', emoji: '🏛️', price: 3200, npcBonus: 8, roadBonus: 0, rentPerCycle: 370, maxLevel: 5 },
  { kind: 'apt_4f', category: 'residential', nameId: 'Apartemen 4 Lantai', nameEn: '4-Floor Apartment', emoji: '🏬', price: 5800, npcBonus: 12, roadBonus: 0, rentPerCycle: 700, maxLevel: 5 },
  { kind: 'apt_6f', category: 'residential', nameId: 'Apartemen 6 Lantai', nameEn: '6-Floor Apartment', emoji: '🏢', price: 9500, npcBonus: 18, roadBonus: 0, rentPerCycle: 1250, maxLevel: 5 },
  { kind: 'apt_8f', category: 'residential', nameId: 'Apartemen 8 Lantai', nameEn: '8-Floor Apartment', emoji: '🏙️', price: 15000, npcBonus: 26, roadBonus: 0, rentPerCycle: 2150, maxLevel: 5 },
  { kind: 'shop_mini', category: 'commercial', nameId: 'Minimarket Kota', nameEn: 'Mini Market', emoji: '🏪', price: 260, npcBonus: 3, roadBonus: 0, rentPerCycle: 36, maxLevel: 5 },
  { kind: 'cafe_plaza', category: 'commercial', nameId: 'Kafe Taman', nameEn: 'Garden Cafe', emoji: '☕', price: 320, npcBonus: 3, roadBonus: 0, rentPerCycle: 44, maxLevel: 5 },
  { kind: 'office_tower', category: 'commercial', nameId: 'Menara Kantor', nameEn: 'Office Tower', emoji: '🏢', price: 650, npcBonus: 6, roadBonus: 0, rentPerCycle: 90, maxLevel: 5 },
  { kind: 'park_fountain', category: 'public', nameId: 'Taman Air Mancur', nameEn: 'Fountain Park', emoji: '⛲', price: 180, npcBonus: 2, roadBonus: 0, rentPerCycle: 12, maxLevel: 5 },
  { kind: 'hospital_clinic', category: 'public', nameId: 'Klinik Kesehatan', nameEn: 'Health Clinic', emoji: '🏥', price: 500, npcBonus: 4, roadBonus: 0, rentPerCycle: 30, maxLevel: 5 },
  { kind: 'road_segment', category: 'infrastructure', nameId: 'Jalan Aspal 12m', nameEn: 'Asphalt Road 12m', emoji: '🛣️', price: 60, npcBonus: 0, roadBonus: 1, rentPerCycle: 0, maxLevel: 3 },
  { kind: 'street_lamp', category: 'infrastructure', nameId: 'Lampu Jalan LED', nameEn: 'LED Street Lamp', emoji: '💡', price: 40, npcBonus: 0, roadBonus: 0, rentPerCycle: 0, maxLevel: 3 },
];

export type PropertyKind =
  | 'house_small'
  | 'house_medium'
  | 'house_2f'
  | 'house_3f'
  | 'apt_4f'
  | 'apt_6f'
  | 'apt_8f';

export interface PropertyTierDef {
  kind: PropertyKind;
  nameId: string;
  nameEn: string;
  emoji: string;
  floors: number;
  price: number;
  rentMin: number;
  rentMax: number;
  descId: string;
  descEn: string;
}

export const PROPERTY_CATALOG: PropertyTierDef[] = [
  {
    kind: 'house_small',
    nameId: 'Rumah Kecil',
    nameEn: 'Small House',
    emoji: '🏠',
    floors: 1,
    price: 450,
    rentMin: 35,
    rentMax: 55,
    descId: 'Hunian 1 lantai nyaman untuk penyewa tunggal atau pekerja baru.',
    descEn: 'Cozy 1-floor starter home for solo tenants.',
  },
  {
    kind: 'house_medium',
    nameId: 'Rumah Sedang',
    nameEn: 'Medium House',
    emoji: '🏡',
    floors: 1,
    price: 950,
    rentMin: 80,
    rentMax: 125,
    descId: 'Rumah keluarga 1 lantai dengan teras luas dan halaman hijau.',
    descEn: 'Spacious 1-floor family home with front yard.',
  },
  {
    kind: 'house_2f',
    nameId: 'Rumah Tingkat 2',
    nameEn: '2-Story House',
    emoji: '🏘️',
    floors: 2,
    price: 1800,
    rentMin: 160,
    rentMax: 240,
    descId: 'Rumah modern 2 lantai dengan balkon atas & harga sewa lebih tinggi.',
    descEn: 'Modern 2-floor house with balcony & higher rent.',
  },
  {
    kind: 'house_3f',
    nameId: 'Rumah Tingkat 3',
    nameEn: '3-Story House',
    emoji: '🏛️',
    floors: 3,
    price: 3200,
    rentMin: 300,
    rentMax: 440,
    descId: 'Townhouse mewah 3 lantai di kawasan elit dengan peminat ramai.',
    descEn: 'Luxury 3-story townhouse with strong tenant demand.',
  },
  {
    kind: 'apt_4f',
    nameId: 'Apartemen 4 Lantai',
    nameEn: '4-Floor Apartment',
    emoji: '🏬',
    floors: 4,
    price: 5800,
    rentMin: 580,
    rentMax: 820,
    descId: 'Gedung apartemen 4 lantai berisi belasan unit sewa aktif.',
    descEn: '4-floor apartment complex with steady multi-unit rent.',
  },
  {
    kind: 'apt_6f',
    nameId: 'Apartemen 6 Lantai',
    nameEn: '6-Floor Apartment',
    emoji: '🏢',
    floors: 6,
    price: 9500,
    rentMin: 1050,
    rentMax: 1450,
    descId: 'Apartemen menengah-tinggi 6 lantai dengan penghasilan sewa besar.',
    descEn: '6-floor mid-rise apartment generating major rental cash.',
  },
  {
    kind: 'apt_8f',
    nameId: 'Apartemen 8 Lantai',
    nameEn: '8-Floor Apartment',
    emoji: '🏙️',
    floors: 8,
    price: 15000,
    rentMin: 1800,
    rentMax: 2500,
    descId: 'Menara Apartemen VIP 8 lantai dengan pemasukan sewa paling besar!',
    descEn: '8-floor VIP apartment tower delivering top rental income!',
  },
];

export interface OwnedProperty {
  propertyId: string;
  kind: PropertyKind | string;
  purchasedAt: string;
  lastRentRoll?: number;
}

export interface EnergyInventory {
  shieldCount: number;
  turboCount: number;
  mealCount: number;
}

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

export interface CityDirectoryEntry {
  cityId: string;
  ownerId: string;
  ownerName: string;
  name: string;
  nameLower: string;
  accessMode: CityAccessMode;
  cityLevel: number;
  buildingCount: number;
  allowVisitRequests: boolean;
}

export interface CityVisitRequest {
  requestId: string;
  cityId: string;
  cityName: string;
  ownerId: string;
  visitorUid: string;
  visitorName: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface RemotePlayerState {
  uid: string;
  displayName: string;
  level: number;
  personalCityId: string;
  worldMode: WorldMode;
  cityId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedKmh: number;
  vehicleType: VehicleType | null;
  passengerOfUid?: string | null;
  passengerSeatIndex?: number;
  isMoving: boolean;
  shirtColor: number;
  pantsColor: number;
  skinColor: number;
  avatarCode?: string;
  characterConfig?: CharacterConfig;
  chatText: string;
  chatAtMs: number;
  online: boolean;
  updatedAtMs: number;
}

export interface LocalPresenceSnapshot {
  displayName?: string;
  worldMode: WorldMode;
  cityId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedKmh: number;
  vehicleType: VehicleType | null;
  passengerOfUid?: string | null;
  passengerSeatIndex?: number;
  isMoving: boolean;
  shirtColor: number;
  pantsColor: number;
  skinColor: number;
  avatarCode?: string;
  characterConfig?: CharacterConfig;
  level: number;
  personalCityId: string;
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
  lastSafePosAt?: number;
  lastSafePosUid?: string;
  personalCityId?: string;
  personalCityObjects?: CityBuildObject[];
  ownedProperties?: OwnedProperty[];
  staminaBonusClaimed?: boolean;
  staminaShieldTimer?: number;
  turboBoostTimer?: number;
  energyPacks?: EnergyInventory;
  jobStreak?: number;
  purchasedShopTags?: string[];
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
    username?: string;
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
  entranceX?: number;
  entranceZ?: number;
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
    | 'express_train_station'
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
    | 'valley_tunnel'
    | 'warehouse'
    | 'farm_plantation'
    | 'giant_slide'
    | 'skateboard_rack'
    | 'halfpipe_ramp';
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

export type JobCategory =
  | 'parcel'
  | 'passenger'
  | 'food_shop'
  | 'fresh_fish'
  | 'clean_house'
  | 'repair_house'
  | 'farm_supply'
  | 'farm_harvest';

export type JobScope = 'in_city' | 'inter_city';

export interface CourierJob {
  id: string;
  title: string;
  jobKind: JobCategory;
  scope: JobScope;
  cityLabel: string;
  pickupLabel: string;
  dropoffLabel: string;
  pickupPos: { x: number; z: number };
  dropoffPos: { x: number; z: number };
  pickedUp: boolean;
  reward: number;
  xpReward: number;
  requiredItemTag?: string;
  requiredItemName?: string;
  requiredFishRarity?: FishItem['rarity'];
  requiredFishName?: string;
  serviceDurationSec?: number;
  hintId: string;
  hintEn: string;
}

export interface ActiveServiceTask {
  jobId: string;
  title: string;
  mode: 'clean_house' | 'repair_house';
  locationLabel: string;
  progress: number;
  durationSec: number;
  reward: number;
  speedMult: number;
}

export interface TimedRushMission {
  id: string;
  title: string;
  destinationName: string;
  targetPos: { x: number; z: number };
  timeLeftSec: number;
  timeLimitSec: number;
  reward: number;
  status: 'active' | 'expired' | 'completed';
}

export interface LastRentSummary {
  total: number;
  marketLabel: string;
  collectedAtMs: number;
  count: number;
}

export type CameraMode = 'third_person' | 'far_chase' | 'hood';

export interface NearbyInteractionOption {
  id: string;
  label: string;
  kind: 'bed' | 'elevator' | 'vehicle' | 'zone' | 'train' | 'courier' | 'fishing' | 'service';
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
  inExpressTrain: boolean;
  expressTrainStationName: string;
  expressTrainSpeedBoost: boolean;
  inCableCar: boolean;
  cableCarStationName: string;
  cableCarSpeedBoost: boolean;
  inFerrisWheel: boolean;
  activeParkRide: 'ferris_wheel' | 'carousel' | 'swing' | 'pirate_ship' | 'giant_slide' | 'halfpipe' | null;
  inBus: boolean;
  currentCityCode: string;
  currentCityName: string;
  busDestinations: BusStopDestination[];
  sleepingOverlay: boolean;
  activeRetailShopId: string | null;
  activeElevator: ElevatorDef | null;
  activeElevatorFloorIdx: number;
  speedBoostTimer: number;
  staminaShieldTimer: number;
  turboBoostTimer: number;
  energyPacks: EnergyInventory;
  staminaBonusClaimed: boolean;
  jobStreak: number;
  purchasedShopTags: string[];
  isPillion: boolean;
  activeVehicleName: string;
  ridingDriverName?: string | null;
  passengerCount?: number;
  maxPassengers?: number;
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
  fishingProgress: number;
  fishingTension: number;
  fishingPulling: boolean;
  fishingFishSurging: boolean;
  fishingPullDir: 'left' | 'right' | 'away' | 'center';
  lastCaughtFish: FishItem | null;
  inventory: FishItem[];
  missions: Mission[];
  activeMission: Mission | null;
  activeMissionTimeLeft: number | null;
  timedRushMission: TimedRushMission | null;
  missionsActive: boolean;
  courierJobActive: boolean;
  serviceJobActive: boolean;
  activeCourierJob: CourierJob | null;
  pendingJobOffer: CourierJob | null;
  activeServiceTask: ActiveServiceTask | null;
  ownedProperties: OwnedProperty[];
  propertyRentCooldownSec: number;
  lastRentSummary: LastRentSummary | null;
  notification: string | null;
  hasDeliveryPackage: boolean;
  playerPos: { x: number; z: number; rot: number };
  trainPos: { x: number; z: number };
  expressTrainPos: { x: number; z: number };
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
    | 'tunnel_portal'
    | 'jobs'
    | 'properties';
  dockCollapsed: boolean;
  language: AppLanguage;
  worldMode: WorldMode;
  activePersonalCity: PersonalCityMeta | null;
  personalCityObjects: CityBuildObject[];
  selectedPersonalCityLotId: string | null;
  vaultProtected: boolean;
  bankBalance: number;
  level: number;
  xp: number;
  xpToNextLevel: number;
  tutorialCompleted: boolean;
  tutorialSteps: TutorialStepItem[];
  onlinePlayerCount: number;
  loginPromptOpen: boolean;
  guestDistanceMeters: number;
  webglError: string | null;
}

export const VEHICLE_SPECS: Record<VehicleType, VehicleSpec> = {
  colt_pickup: {
    id: 'colt_pickup',
    name: 'Mobil Colt Bak Terbuka',
    type: 'colt_pickup',
    maxSpeed: 98,
    acceleration: 31,
    handling: 2.5,
    color: 0xeab308,
    price: 0,
    maxPassengers: 3,
    tierLabel: 'GRATIS · BAK 4 ORANG',
    tierBadgeColor: '#22c55e',
  },
  motor_roda3: {
    id: 'motor_roda3',
    name: 'Motor Roda 3 Bak Terbuka',
    type: 'motor_roda3',
    maxSpeed: 84,
    acceleration: 36,
    handling: 3.4,
    color: 0xdc2626,
    price: 0,
    maxPassengers: 3,
    tierLabel: 'GRATIS · RODA 3 BAK',
    tierBadgeColor: '#10b981',
  },
  sedan_cabrio: {
    id: 'sedan_cabrio',
    name: 'Sedan Cabrio VIP (Berbayar)',
    type: 'sedan_cabrio',
    maxSpeed: 138,
    acceleration: 42,
    handling: 3.0,
    color: 0x7c3aed,
    price: 550,
    maxPassengers: 3,
    tierLabel: 'BERBAYAR · 4 ORANG',
    tierBadgeColor: '#a855f7',
  },
  jeep_open: {
    id: 'jeep_open',
    name: 'Mobil Jeep Bak Terbuka 4x4 (Berbayar)',
    type: 'jeep_open',
    maxSpeed: 128,
    acceleration: 39,
    handling: 2.8,
    color: 0x15803d,
    price: 750,
    maxPassengers: 3,
    tierLabel: 'BERBAYAR · JEEP 4x4',
    tierBadgeColor: '#f59e0b',
  },
  cub: {
    id: 'cub',
    name: 'Motor Cub / Bebek',
    type: 'cub',
    maxSpeed: 84,
    acceleration: 38,
    handling: 4.3,
    color: 0x0e7490,
    price: 90,
    maxPassengers: 2,
    tierLabel: 'TIER 1 - CUB (3 ORANG)',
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
    maxPassengers: 2,
    tierLabel: 'TIER 2 - SCOOTER (3 ORANG)',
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
    maxPassengers: 2,
    tierLabel: 'TIER 3 - STREET (3 ORANG)',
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
    maxPassengers: 2,
    tierLabel: 'TIER 4 - SPORT (3 ORANG)',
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
    maxPassengers: 2,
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
    maxPassengers: 3,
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
    maxPassengers: 2,
  },
  skateboard: {
    id: 'skateboard',
    name: 'StreetPro Skateboard',
    type: 'skateboard',
    maxSpeed: 56,
    acceleration: 50,
    handling: 5.4,
    color: 0xf97316,
    price: 0,
    maxPassengers: 0,
    tierLabel: 'Gratis / Arena Skate',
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
    category: 'story',
  },
  {
    id: 'm_timed_lake',
    title: '11. Tantangan Kilat: Ke Danau Biru (75 dtk)',
    description: 'Misi Aplikasi Berwaktu! Capai Dermaga Danau Biru (X: 68, Z: 22) dalam waktu 75 detik.',
    reward: 240,
    completed: false,
    progress: 0,
    goal: 1,
    targetPos: { x: 68, z: 22 },
    timeLimitSec: 75,
    timeLeftSec: 75,
    category: 'timed',
  },
  {
    id: 'm_timed_sakura',
    title: '12. Tantangan Kilat: Taman Sakura (90 dtk)',
    description: 'Misi Aplikasi Berwaktu! Kendarai kendaraan atau berlari menuju Taman Sakura (X: 217, Z: 196) dalam 90 detik.',
    reward: 280,
    completed: false,
    progress: 0,
    goal: 1,
    targetPos: { x: 217, z: 196 },
    timeLimitSec: 90,
    timeLeftSec: 90,
    category: 'timed',
  },
  {
    id: 'm_service_clean',
    title: '13. Jasa Bersihkan Rumah Warga',
    description: 'Aktifkan Layanan Jasa di menu Tugas & Job, lalu selesaikan 1 pesanan membersihkan rumah.',
    reward: 220,
    completed: false,
    progress: 0,
    goal: 1,
    targetPos: { x: -62, z: 20 },
    category: 'service',
  },
  {
    id: 'm_service_repair',
    title: '14. Jasa Perbaiki Rumah Warga',
    description: 'Terima pesanan perbaikan rumah di menu Tugas & Job lalu perbaiki rumah tujuan.',
    reward: 260,
    completed: false,
    progress: 0,
    goal: 1,
    targetPos: { x: -20, z: -57 },
    category: 'service',
  },
  {
    id: 'm_timed_north',
    title: '15. Tantangan Antar Kota: Kota Utara (120 dtk)',
    description: 'Misi Aplikasi Berwaktu! Menuju Stasiun Kota Utara [KU1] (X: 0, Z: -320) dalam 120 detik.',
    reward: 360,
    completed: false,
    progress: 0,
    goal: 1,
    targetPos: { x: 0, z: -320 },
    timeLimitSec: 120,
    timeLeftSec: 120,
    category: 'timed',
  },
  {
    id: 'm_buy_property',
    title: '16. Juragan Properti Pertama',
    description: 'Kumpulkan uang lalu beli minimal 1 Rumah Kecil atau Apartemen di menu Properti & Sewa.',
    reward: 350,
    completed: false,
    progress: 0,
    goal: 1,
    category: 'property',
  },
];
