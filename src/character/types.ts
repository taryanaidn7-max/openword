// Original Cute Geometric Adventure 3D Character System — Modular Data Types & JSON Schema

export type BaseModelId = 'base_01' | 'base_02' | 'base_03' | 'base_04';

export type EyeStyleId =
  | 'eyes_round'
  | 'eyes_happy'
  | 'eyes_sleepy'
  | 'eyes_sparkle'
  | 'eyes_curious'
  | 'eyes_serious'
  | 'eyes_cute_geo'
  | 'eyes_robot'
  | 'eyes_star'
  | 'eyes_wink_bright';

export type EyebrowStyleId = 'brow_normal' | 'brow_raised' | 'brow_angry' | 'brow_sad' | 'brow_surprised';

export type MouthStyleId =
  | 'mouth_smile'
  | 'mouth_big_smile'
  | 'mouth_small_smile'
  | 'mouth_laugh'
  | 'mouth_open'
  | 'mouth_sad'
  | 'mouth_surprised'
  | 'mouth_angry'
  | 'mouth_neutral'
  | 'mouth_playful';

export type EmotionId =
  | 'happy'
  | 'very_happy'
  | 'laughing'
  | 'sad'
  | 'angry'
  | 'surprised'
  | 'confused'
  | 'sleepy'
  | 'embarrassed'
  | 'excited'
  | 'scared'
  | 'thinking'
  | 'crying'
  | 'wink'
  | 'love'
  | 'determined';

export type PersonalityId = 'cheerful' | 'curious' | 'calm' | 'brave' | 'shy' | 'playful';

export type MoodId = 'happy' | 'relaxed' | 'excited' | 'tired' | 'curious';

export type SignatureDetailId =
  | 'sig_emblem'
  | 'sig_stitch'
  | 'sig_shoulder'
  | 'sig_wristband'
  | 'sig_sole_motif';

export type ClothingPatternId =
  | 'solid'
  | 'gradient'
  | 'geo_lines'
  | 'polkadot'
  | 'abstract'
  | 'adventure';

export type CharacterAnimationId =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'fall'
  | 'land'
  | 'wave'
  | 'celebrate'
  | 'sit'
  | 'sleep'
  | 'dance'
  | 'interact'
  | 'pickup'
  | 'carry';

export type IdlePoseId =
  | 'none'
  | 'idle_yawn'
  | 'idle_stretch'
  | 'idle_pockets'
  | 'idle_fix_hair'
  | 'idle_look_around'
  | 'idle_bounce';

export type AssetCategory =
  | 'base'
  | 'headwear'
  | 'hair'
  | 'top'
  | 'bottom'
  | 'shoes'
  | 'accessories'
  | 'special'
  | 'signature';

export type AssetSlot =
  | 'base'
  | 'head_top'
  | 'hair'
  | 'torso'
  | 'legs'
  | 'feet'
  | 'face_glasses'
  | 'back'
  | 'wrist'
  | 'neck'
  | 'hands'
  | 'ears'
  | 'chest_pin'
  | 'companion'
  | 'fx_aura'
  | 'signature';

export type AssetRarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Signature';

export type MaterialFinish = 'matte' | 'satin' | 'glossy' | 'metallic' | 'fabric';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface SlotTransform {
  offset: Vec3Tuple;
  rotation: Vec3Tuple;
  scale: number;
}

export interface BodyProportions {
  headWidth: number;
  torsoWidth: number;
  armThickness: number;
  thighThickness: number;
  calfThickness: number;
}

export interface SlotColorSet {
  primary: string;
  secondary: string;
  accent: string;
  patternColor: string;
  pattern?: ClothingPatternId;
  material?: MaterialFinish;
}

export interface CharacterAssetDef {
  id: string;
  name: string;
  nameEn: string;
  category: AssetCategory;
  slot: AssetSlot;
  modelPath: string; // Modular logical path e.g. /assets/characters/clothing/tops/hoodie.glb
  material: MaterialFinish;
  defaultColor: string;
  defaultSecondary?: string;
  defaultAccent?: string;
  size: Vec3Tuple;
  offset: Vec3Tuple;
  rotation: Vec3Tuple;
  scale: number;
  unlocked: boolean;
  rarity: AssetRarity;
  version: string;
  living?: boolean;
  description?: string;
  // Optional custom user/admin imported data
  isCustom?: boolean;
  customGlbDataUrl?: string;
  customTextureDataUrl?: string;
  customThumbnailDataUrl?: string;
}

export interface CharacterConfigJSON {
  characterId: string;
  name: string;
  version: string;
  baseModel: BaseModelId;
  skinColor: string;
  personality: PersonalityId;
  mood: MoodId;
  signatureDetail: SignatureDetailId;
  face: {
    eyes: EyeStyleId;
    eyebrows: EyebrowStyleId;
    mouth: MouthStyleId;
    emotion: EmotionId;
    eyeColor: string;
    blushColor: string;
    lipColor?: string;
  };
  hair: {
    assetId: string;
    color: string;
    secondaryColor: string;
  };
  clothing: {
    headwear: string; // 'none' or assetId
    top: string;
    bottom: string;
    shoes: string;
  };
  accessories: string[]; // independent multi-slot accessories
  specialItem: string; // 'none' or special assetId
  colors: {
    headwear: SlotColorSet;
    top: SlotColorSet;
    bottom: SlotColorSet;
    shoes: SlotColorSet;
    accessories: SlotColorSet;
    special: SlotColorSet;
  };
  transforms: Record<string, SlotTransform>;
  bodyProportions?: BodyProportions;
  customTextureMap?: Record<string, string>; // slot -> PNG data URL
  updatedAt?: number;
}

export const DEFAULT_SLOT_TRANSFORM: SlotTransform = {
  offset: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: 1,
};

export const DEFAULT_BODY_PROPORTIONS: BodyProportions = {
  headWidth: 1,
  torsoWidth: 1,
  armThickness: 1,
  thighThickness: 1,
  calfThickness: 1,
};

export const DEFAULT_CHARACTER_CONFIG: CharacterConfigJSON = {
  characterId: 'character_001',
  name: 'Petualang Ceria',
  version: '2.3.0',
  baseModel: 'base_01',
  skinColor: '#FFD1AD',
  personality: 'cheerful',
  mood: 'happy',
  signatureDetail: 'sig_emblem',
  face: {
    eyes: 'eyes_cute_geo',
    eyebrows: 'brow_normal',
    mouth: 'mouth_smile',
    emotion: 'happy',
    eyeColor: '#111622',
    blushColor: '#FF9B85',
    lipColor: '#141824',
  },
  hair: {
    assetId: 'hair_bangs',
    color: '#5E2F16',
    secondaryColor: '#4E2510',
  },
  clothing: {
    headwear: 'hat_casual',
    top: 'top_hoodie',
    bottom: 'bot_jeans',
    shoes: 'shoe_sneakers',
  },
  accessories: ['acc_backpack'],
  specialItem: 'none',
  colors: {
    headwear: {
      primary: '#EF333A',
      secondary: '#FFFFFF',
      accent: '#FBBF24',
      patternColor: '#FFFFFF',
      pattern: 'solid',
      material: 'matte',
    },
    top: {
      primary: '#EF333A',
      secondary: '#FFFFFF',
      accent: '#FBBF24',
      patternColor: '#FCA5A5',
      pattern: 'solid',
      material: 'matte',
    },
    bottom: {
      primary: '#2A3552',
      secondary: '#202942',
      accent: '#4C5C80',
      patternColor: '#4C5C80',
      pattern: 'solid',
      material: 'matte',
    },
    shoes: {
      primary: '#EF333A',
      secondary: '#FFFFFF',
      accent: '#F59E0B',
      patternColor: '#FFFFFF',
      pattern: 'solid',
      material: 'matte',
    },
    accessories: {
      primary: '#3B2620',
      secondary: '#261A18',
      accent: '#D97706',
      patternColor: '#94A3B8',
      pattern: 'solid',
      material: 'matte',
    },
    special: {
      primary: '#38BDF8',
      secondary: '#FDE047',
      accent: '#A855F7',
      patternColor: '#FFFFFF',
      pattern: 'solid',
      material: 'glossy',
    },
  },
  transforms: {},
  bodyProportions: { ...DEFAULT_BODY_PROPORTIONS },
};

export function cloneCharacterConfig(cfg: CharacterConfigJSON): CharacterConfigJSON {
  return JSON.parse(JSON.stringify(cfg));
}

export function normalizeHex(input: string, fallback = '#3B82F6'): string {
  const clean = (input || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toUpperCase()}`;
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const safe = normalizeHex(hex, '#FFFFFF');
  return {
    r: parseInt(safe.slice(1, 3), 16),
    g: parseInt(safe.slice(3, 5), 16),
    b: parseInt(safe.slice(5, 7), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(Number.isFinite(n) ? n : 0)));
  return (
    '#' +
    clamp(r).toString(16).padStart(2, '0') +
    clamp(g).toString(16).padStart(2, '0') +
    clamp(b).toString(16).padStart(2, '0')
  ).toUpperCase();
}

export function hexNumberToCss(num: number): string {
  return `#${Math.max(0, Math.min(0xffffff, Math.floor(num))).toString(16).padStart(6, '0').toUpperCase()}`;
}

export function cssToHexNumber(hex: string, fallback = 0x3b82f6): number {
  const safe = normalizeHex(hex, '');
  if (!safe) return fallback;
  return parseInt(safe.slice(1), 16);
}
