// Server-authoritative economy, vehicle, shop, mission, and personal city building catalog.
// Clients cannot override prices, rewards, or bounds — all mutations are validated here.

export type CityObjectCategory = 'residential' | 'commercial' | 'public' | 'infrastructure';

export interface CityBuildItemDef {
  kind: string;
  category: CityObjectCategory;
  nameId: string;
  nameEn: string;
  price: number;
  npcBonus: number;
  roadBonus: number;
  rentPerCycle: number;
  maxLevel: number;
}

export const CITY_BUILD_BOUNDS = {
  minX: -112,
  maxX: 112,
  minZ: -102,
  maxZ: 112,
  maxObjects: 250,
} as const;

export const CITY_BUILD_CATALOG: Record<string, CityBuildItemDef> = {
  house_cozy: {
    kind: 'house_cozy',
    category: 'residential',
    nameId: 'Rumah Minimalis',
    nameEn: 'Cozy House',
    price: 150,
    npcBonus: 2,
    roadBonus: 0,
    rentPerCycle: 18,
    maxLevel: 5,
  },
  villa_modern: {
    kind: 'villa_modern',
    category: 'residential',
    nameId: 'Villa Modern',
    nameEn: 'Modern Villa',
    price: 380,
    npcBonus: 4,
    roadBonus: 0,
    rentPerCycle: 45,
    maxLevel: 5,
  },
  shop_mini: {
    kind: 'shop_mini',
    category: 'commercial',
    nameId: 'Minimarket Kota',
    nameEn: 'Mini Market',
    price: 260,
    npcBonus: 3,
    roadBonus: 0,
    rentPerCycle: 36,
    maxLevel: 5,
  },
  cafe_plaza: {
    kind: 'cafe_plaza',
    category: 'commercial',
    nameId: 'Kafe Taman',
    nameEn: 'Garden Cafe',
    price: 320,
    npcBonus: 3,
    roadBonus: 0,
    rentPerCycle: 44,
    maxLevel: 5,
  },
  office_tower: {
    kind: 'office_tower',
    category: 'commercial',
    nameId: 'Menara Kantor',
    nameEn: 'Office Tower',
    price: 650,
    npcBonus: 6,
    roadBonus: 0,
    rentPerCycle: 90,
    maxLevel: 5,
  },
  park_fountain: {
    kind: 'park_fountain',
    category: 'public',
    nameId: 'Taman Air Mancur',
    nameEn: 'Fountain Park',
    price: 180,
    npcBonus: 2,
    roadBonus: 0,
    rentPerCycle: 12,
    maxLevel: 5,
  },
  hospital_clinic: {
    kind: 'hospital_clinic',
    category: 'public',
    nameId: 'Klinik Kesehatan',
    nameEn: 'Health Clinic',
    price: 500,
    npcBonus: 4,
    roadBonus: 0,
    rentPerCycle: 30,
    maxLevel: 5,
  },
  road_segment: {
    kind: 'road_segment',
    category: 'infrastructure',
    nameId: 'Jalan Aspal 12m',
    nameEn: 'Asphalt Road 12m',
    price: 60,
    npcBonus: 0,
    roadBonus: 1,
    rentPerCycle: 0,
    maxLevel: 3,
  },
  street_lamp: {
    kind: 'street_lamp',
    category: 'infrastructure',
    nameId: 'Lampu Jalan LED',
    nameEn: 'LED Street Lamp',
    price: 40,
    npcBonus: 0,
    roadBonus: 0,
    rentPerCycle: 0,
    maxLevel: 3,
  },
};

export const VEHICLE_PRICES: Record<string, number> = {
  cub: 90,
  scooter: 140,
  street_naked: 260,
  motorsport: 390,
  sedan: 0,
  terios: 230,
  boxtruck: 280,
  citybus: 360,
  motorbike: 300,
  sport: 450,
  suv: 250,
  pickup: 180,
  bicycle: 0,
  jetski: 220,
  boat: 0,
  police: 380,
  ambulance: 340,
  firetruck: 420,
  bus: 0,
  helicopter: 3500,
};

export const STARTER_VEHICLES = ['sedan', 'pickup', 'bicycle', 'boat'] as const;

export const SHOP_ITEM_PRICES: Record<string, number> = {
  ic_choco: 8,
  ic_straw: 12,
  ic_matcha: 15,
  ic_waffle: 18,
  cf_latte: 10,
  cf_croissant: 12,
  cf_donut: 9,
  cf_cake: 16,
  bk_spesial: 14,
  bk_mieayam: 12,
  bk_esteh: 6,
  bk_sate: 15,
  sv_cotton: 8,
  sv_popcorn: 10,
  sv_energy: 14,
  sv_plush: 25,
};

export const TRANSIT_FARES: Record<string, number> = {
  park_ride: 15,
  train: 10,
  cable_car: 12,
  bus: 8,
  gas_refill: 25,
};

export const MISSION_REWARDS: Record<string, number> = {
  m_explore: 100,
  m_drive: 120,
  m_lake: 150,
  m_fish3: 250,
  m_sell_fish: 200,
  m_delivery: 300,
  m_gas: 180,
  m_bridge: 220,
  m_railway: 250,
  m_secret: 500,
};

export const TUTORIAL_STEPS = [
  'move',
  'drive',
  'work',
  'earn',
  'valley_tunnel',
  'personal_city',
] as const;

export const FISH_RARITY_BASE_PRICE: Record<string, number> = {
  Common: 25,
  Uncommon: 50,
  Rare: 85,
  Epic: 150,
  Legendary: 350,
};

export const FISH_SIZE_MULTIPLIER: Record<string, number> = {
  Kecil: 0.6,
  Sedang: 1.0,
  'Cukup Besar': 1.5,
  Besar: 2.2,
  'Sangat Besar': 3.2,
};

export function computeServerFishPrice(rarity: string, size?: string): number {
  const base = FISH_RARITY_BASE_PRICE[rarity] ?? 25;
  const mult = size && FISH_SIZE_MULTIPLIER[size] ? FISH_SIZE_MULTIPLIER[size] : 1.0;
  return Math.max(5, Math.round(base * mult));
}

export function getXpToNextLevel(level: number): number {
  return 100 + Math.max(0, level - 1) * 50;
}
