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
  house_small: {
    kind: 'house_small',
    category: 'residential',
    nameId: 'Rumah Kecil (1 Lantai)',
    nameEn: 'Small House (1F)',
    price: 450,
    npcBonus: 2,
    roadBonus: 0,
    rentPerCycle: 45,
    maxLevel: 5,
  },
  house_medium: {
    kind: 'house_medium',
    category: 'residential',
    nameId: 'Rumah Sedang (1 Lantai)',
    nameEn: 'Medium House (1F)',
    price: 950,
    npcBonus: 4,
    roadBonus: 0,
    rentPerCycle: 102,
    maxLevel: 5,
  },
  house_2f: {
    kind: 'house_2f',
    category: 'residential',
    nameId: 'Rumah Tingkat 2',
    nameEn: '2-Story House',
    price: 1800,
    npcBonus: 6,
    roadBonus: 0,
    rentPerCycle: 200,
    maxLevel: 5,
  },
  house_3f: {
    kind: 'house_3f',
    category: 'residential',
    nameId: 'Rumah Tingkat 3',
    nameEn: '3-Story House',
    price: 3200,
    npcBonus: 8,
    roadBonus: 0,
    rentPerCycle: 370,
    maxLevel: 5,
  },
  apt_4f: {
    kind: 'apt_4f',
    category: 'residential',
    nameId: 'Apartemen 4 Lantai',
    nameEn: '4-Floor Apartment',
    price: 5800,
    npcBonus: 12,
    roadBonus: 0,
    rentPerCycle: 700,
    maxLevel: 5,
  },
  apt_6f: {
    kind: 'apt_6f',
    category: 'residential',
    nameId: 'Apartemen 6 Lantai',
    nameEn: '6-Floor Apartment',
    price: 9500,
    npcBonus: 18,
    roadBonus: 0,
    rentPerCycle: 1250,
    maxLevel: 5,
  },
  apt_8f: {
    kind: 'apt_8f',
    category: 'residential',
    nameId: 'Apartemen 8 Lantai',
    nameEn: '8-Floor Apartment',
    price: 15000,
    npcBonus: 26,
    roadBonus: 0,
    rentPerCycle: 2150,
    maxLevel: 5,
  },
};

export interface ServerPropertyDef {
  kind: string;
  nameId: string;
  nameEn: string;
  floors: number;
  price: number;
  rentMin: number;
  rentMax: number;
}

export const PROPERTY_CATALOG: Record<string, ServerPropertyDef> = {
  house_small: { kind: 'house_small', nameId: 'Rumah Kecil', nameEn: 'Small House', floors: 1, price: 450, rentMin: 35, rentMax: 55 },
  house_medium: { kind: 'house_medium', nameId: 'Rumah Sedang', nameEn: 'Medium House', floors: 1, price: 950, rentMin: 80, rentMax: 125 },
  house_2f: { kind: 'house_2f', nameId: 'Rumah Tingkat 2', nameEn: '2-Story House', floors: 2, price: 1800, rentMin: 160, rentMax: 240 },
  house_3f: { kind: 'house_3f', nameId: 'Rumah Tingkat 3', nameEn: '3-Story House', floors: 3, price: 3200, rentMin: 300, rentMax: 440 },
  apt_4f: { kind: 'apt_4f', nameId: 'Apartemen 4 Lantai', nameEn: '4-Floor Apartment', floors: 4, price: 5800, rentMin: 580, rentMax: 820 },
  apt_6f: { kind: 'apt_6f', nameId: 'Apartemen 6 Lantai', nameEn: '6-Floor Apartment', floors: 6, price: 9500, rentMin: 1050, rentMax: 1450 },
  apt_8f: { kind: 'apt_8f', nameId: 'Apartemen 8 Lantai', nameEn: '8-Floor Apartment', floors: 8, price: 15000, rentMin: 1800, rentMax: 2500 },
};

export const VEHICLE_PRICES: Record<string, number> = {
  colt_pickup: 0,
  motor_roda3: 0,
  sedan_cabrio: 550,
  jeep_open: 750,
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
  ic_donut: 9,
  cf_latte: 10,
  cf_croissant: 12,
  cf_donut: 9,
  cf_cake: 16,
  bk_spesial: 14,
  bk_mieayam: 12,
  bk_esteh: 6,
  bk_sate: 15,
  bk_donut: 9,
  sv_cotton: 8,
  sv_popcorn: 10,
  sv_energy: 14,
  sv_donut: 9,
  sv_plush: 25,
  st_shield: 35,
  st_turbo: 45,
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
  m_timed_lake: 240,
  m_timed_sakura: 280,
  m_timed_north: 360,
  m_service_clean: 220,
  m_service_repair: 260,
  m_buy_property: 350,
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
  Jumbo: 5.5,
  'Super Besar': 12.0,
};

export function computeServerFishPrice(rarity: string, size?: string): number {
  const base = FISH_RARITY_BASE_PRICE[rarity] ?? 25;
  const mult = size && FISH_SIZE_MULTIPLIER[size] ? FISH_SIZE_MULTIPLIER[size] : 1.0;
  return Math.max(5, Math.round(base * mult));
}

export function computeServerFishBuyPrice(rarity: string, size?: string): number {
  // Strictly higher than resell price so players cannot profit by buying & reselling at Fish Market
  return Math.max(10, Math.round(computeServerFishPrice(rarity, size) * 1.18));
}

export function getXpToNextLevel(level: number): number {
  return 100 + Math.max(0, level - 1) * 50;
}
