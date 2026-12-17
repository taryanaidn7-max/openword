import {
  BUILTIN_ASSETS,
  DEFAULT_BODY_PROPORTIONS,
  DEFAULT_CHARACTER_CONFIG,
  DEFAULT_TRANSFORM,
  EYE_DEFAULT_COLORS,
  EYEBROW_OPTIONS,
  EYE_OPTIONS,
  MOUTH_OPTIONS,
} from '../assets/characters/catalog';
import { validateCharacterJSON } from '../storage/studioStorage';
import type { CharacterConfig, ModularAsset } from '../types/character';

const B64_URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const BASE_IDS = BUILTIN_ASSETS.filter((a) => a.category === 'base').map((a) => a.id);
const HEADWEAR_IDS = BUILTIN_ASSETS.filter((a) => a.category === 'headwear').map((a) => a.id);
const HAIR_IDS = BUILTIN_ASSETS.filter((a) => a.category === 'hair').map((a) => a.id);
const TOP_IDS = BUILTIN_ASSETS.filter((a) => a.category === 'top').map((a) => a.id);
const BOTTOM_IDS = BUILTIN_ASSETS.filter((a) => a.category === 'bottom').map((a) => a.id);
const SHOES_IDS = BUILTIN_ASSETS.filter((a) => a.category === 'footwear').map((a) => a.id);
const HEAD_MODELS = ['default', 'anime', 'custom_glb'] as const;

const ASSET_BY_ID = new Map<string, ModularAsset>(BUILTIN_ASSETS.map((a) => [a.id, a]));

export function hexNumberToCss(num: number | undefined, fallback: string): string {
  if (typeof num !== 'number' || !Number.isFinite(num)) return fallback;
  const clamped = Math.max(0, Math.min(0xffffff, Math.round(num)));
  return `#${clamped.toString(16).padStart(6, '0').toUpperCase()}`;
}

export function cssColorToHexNumber(raw: string | undefined, fallback: number): number {
  if (!raw || typeof raw !== 'string') return fallback;
  const cleaned = raw.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return fallback;
  const parsed = parseInt(cleaned, 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function packColor9(cssHex: string | undefined, fallbackHex: string): number {
  const num = cssColorToHexNumber(cssHex, cssColorToHexNumber(fallbackHex, 0xffffff));
  const r = Math.min(7, Math.round(((num >> 16) & 0xff) / 36.43));
  const g = Math.min(7, Math.round(((num >> 8) & 0xff) / 36.43));
  const b = Math.min(7, Math.round((num & 0xff) / 36.43));
  return (r << 6) | (g << 3) | b;
}

function unpackColor9(bits: number): string {
  const r = Math.round(((bits >> 6) & 7) * (255 / 7));
  const g = Math.round(((bits >> 3) & 7) * (255 / 7));
  const b = Math.round((bits & 7) * (255 / 7));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0').toUpperCase()}`;
}

function shadeCssColor(hex: string, factor: number): string {
  const num = cssColorToHexNumber(hex, 0x808080);
  const r = Math.max(0, Math.min(255, Math.round(((num >> 16) & 0xff) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((num >> 8) & 0xff) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((num & 0xff) * factor)));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0').toUpperCase()}`;
}

function indexOrZero(list: readonly string[], value: string | undefined): number {
  if (!value) return 0;
  const idx = list.indexOf(value);
  return idx >= 0 ? idx : 0;
}

/**
 * Packs a CharacterConfig into an exact 16-character URL-safe string (96 bits)
 * compatible with `publicProfiles/{uid}.avatarColor` (string <= 16 chars).
 */
export function encodeCompactAvatarCode(cfg: CharacterConfig | null | undefined): string {
  const safe = cfg ?? DEFAULT_CHARACTER_CONFIG;
  const version = 1;
  const baseIdx = indexOrZero(BASE_IDS, safe.baseModel);
  const headModelRaw = safe.headModel === 'anime' ? 'anime' : 'default';
  const headModelIdx = HEAD_MODELS.indexOf(headModelRaw);
  const hairId = safe.hair?.assetId === 'hair_custom_glb' ? 'hair_short' : safe.hair?.assetId;
  const hairIdx = indexOrZero(HAIR_IDS, hairId);
  const hairColor9 = packColor9(safe.hair?.colors?.primary, '#3D3430');
  const headwearIdx = indexOrZero(HEADWEAR_IDS, safe.clothing?.headwear?.assetId);
  const headwearColor9 = packColor9(safe.clothing?.headwear?.colors?.primary, '#EF4444');
  const topIdx = indexOrZero(TOP_IDS, safe.clothing?.top?.assetId);
  const topSecColor9 = packColor9(safe.clothing?.top?.colors?.secondary, '#FFFFFF');
  const bottomIdx = indexOrZero(BOTTOM_IDS, safe.clothing?.bottom?.assetId);
  const shoesIdx = indexOrZero(SHOES_IDS, safe.clothing?.shoes?.assetId);
  const shoesColor9 = packColor9(safe.clothing?.shoes?.colors?.primary, '#74DE96');
  const eyesIdx = Math.max(
    0,
    EYE_OPTIONS.findIndex((o) => o.id === safe.face?.eyes)
  );
  const mouthIdx = Math.max(
    0,
    MOUTH_OPTIONS.findIndex((o) => o.id === safe.face?.mouth)
  );
  const browsIdx = Math.max(
    0,
    EYEBROW_OPTIONS.findIndex((o) => o.id === safe.face?.eyebrows)
  );
  const hasGlasses = Array.isArray(safe.accessories) && safe.accessories.includes('acc_glasses') ? 1 : 0;

  const fields: Array<[number, number]> = [
    [version, 3],
    [baseIdx, 3],
    [headModelIdx, 2],
    [hairIdx, 7],
    [hairColor9, 9],
    [headwearIdx, 4],
    [headwearColor9, 9],
    [topIdx, 9],
    [topSecColor9, 9],
    [bottomIdx, 7],
    [shoesIdx, 3],
    [shoesColor9, 9],
    [eyesIdx, 7],
    [mouthIdx, 7],
    [browsIdx, 7],
    [hasGlasses, 1],
  ];

  let packed = 0n;
  let bitOffset = 0n;
  for (const [val, width] of fields) {
    const mask = (1n << BigInt(width)) - 1n;
    packed |= (BigInt(Math.max(0, val)) & mask) << bitOffset;
    bitOffset += BigInt(width);
  }

  let out = '';
  for (let i = 0; i < 16; i++) {
    const idx = Number((packed >> BigInt(i * 6)) & 63n);
    out += B64_URL[idx];
  }
  return out;
}

const DEFAULT_AVATAR_CODE = encodeCompactAvatarCode(DEFAULT_CHARACTER_CONFIG);

export function decodeCompactAvatarCode(
  code: string | null | undefined,
  colors: { shirtColor: number; pantsColor: number; skinColor: number }
): CharacterConfig {
  const base: CharacterConfig = JSON.parse(JSON.stringify(DEFAULT_CHARACTER_CONFIG));
  const skinCss = hexNumberToCss(colors.skinColor, base.skinColor);
  const topPrimaryCss = hexNumberToCss(colors.shirtColor, base.clothing.top.colors.primary);
  const bottomPrimaryCss = hexNumberToCss(colors.pantsColor, base.clothing.bottom.colors.primary);

  const defaultTopPrimary = DEFAULT_CHARACTER_CONFIG.clothing.top.colors.primary.toUpperCase();
  const defaultBottomPrimary = DEFAULT_CHARACTER_CONFIG.clothing.bottom.colors.primary.toUpperCase();

  base.skinColor = skinCss;
  if (topPrimaryCss !== defaultTopPrimary) {
    base.clothing.top.colors = {
      ...base.clothing.top.colors,
      primary: topPrimaryCss,
      secondary: shadeCssColor(topPrimaryCss, 0.8),
      patternColor: shadeCssColor(topPrimaryCss, 0.85),
      pattern: 'solid',
    };
  }
  if (bottomPrimaryCss !== defaultBottomPrimary) {
    base.clothing.bottom.colors = {
      ...base.clothing.bottom.colors,
      primary: bottomPrimaryCss,
      secondary: shadeCssColor(bottomPrimaryCss, 0.78),
      accent: shadeCssColor(bottomPrimaryCss, 1.35),
      patternColor: shadeCssColor(bottomPrimaryCss, 0.65),
      pattern: 'solid',
    };
  }

  if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{16}$/.test(code) || code === DEFAULT_AVATAR_CODE) {
    return base;
  }

  let packed = 0n;
  for (let i = 0; i < 16; i++) {
    const charIdx = B64_URL.indexOf(code[i]);
    if (charIdx < 0) return base;
    packed |= BigInt(charIdx) << BigInt(i * 6);
  }

  let bitOffset = 0n;
  const readBits = (width: number): number => {
    const mask = (1n << BigInt(width)) - 1n;
    const v = Number((packed >> bitOffset) & mask);
    bitOffset += BigInt(width);
    return v;
  };

  const version = readBits(3);
  if (version !== 1) return base;

  const baseIdx = readBits(3);
  const headModelIdx = readBits(2);
  const hairIdx = readBits(7);
  const hairColor9 = readBits(9);
  const headwearIdx = readBits(4);
  const headwearColor9 = readBits(9);
  const topIdx = readBits(9);
  const topSecColor9 = readBits(9);
  const bottomIdx = readBits(7);
  const shoesIdx = readBits(3);
  const shoesColor9 = readBits(9);
  const eyesIdx = readBits(7);
  const mouthIdx = readBits(7);
  const browsIdx = readBits(7);
  const hasGlasses = readBits(1);

  const baseModel = BASE_IDS[baseIdx] ?? base.baseModel;
  const headModel = HEAD_MODELS[headModelIdx] === 'anime' ? 'anime' : 'default';
  const hairId = HAIR_IDS[hairIdx] ?? base.hair.assetId;
  const headwearId = HEADWEAR_IDS[headwearIdx] ?? base.clothing.headwear.assetId;
  const topId = TOP_IDS[topIdx] ?? base.clothing.top.assetId;
  const bottomId = BOTTOM_IDS[bottomIdx] ?? base.clothing.bottom.assetId;
  const shoesId = SHOES_IDS[shoesIdx] ?? base.clothing.shoes.assetId;

  const defaultHairColor9 = packColor9(DEFAULT_CHARACTER_CONFIG.hair.colors.primary, '#3D3430');
  const hairCss =
    hairColor9 === defaultHairColor9
      ? DEFAULT_CHARACTER_CONFIG.hair.colors.primary
      : unpackColor9(hairColor9);
  const headwearCss = unpackColor9(headwearColor9);
  const defaultTopSec9 = packColor9(DEFAULT_CHARACTER_CONFIG.clothing.top.colors.secondary, '#74AC2B');
  const topSecCss =
    topId === DEFAULT_CHARACTER_CONFIG.clothing.top.assetId && topSecColor9 === defaultTopSec9
      ? DEFAULT_CHARACTER_CONFIG.clothing.top.colors.secondary
      : unpackColor9(topSecColor9);
  const defaultShoes9 = packColor9(DEFAULT_CHARACTER_CONFIG.clothing.shoes.colors.primary, '#74DE96');
  const shoesCss =
    shoesId === DEFAULT_CHARACTER_CONFIG.clothing.shoes.assetId && shoesColor9 === defaultShoes9
      ? DEFAULT_CHARACTER_CONFIG.clothing.shoes.colors.primary
      : unpackColor9(shoesColor9);

  const topAsset = ASSET_BY_ID.get(topId);
  const bottomAsset = ASSET_BY_ID.get(bottomId);
  const headwearAsset = ASSET_BY_ID.get(headwearId);
  const shoesAsset = ASSET_BY_ID.get(shoesId);

  const eyes = EYE_OPTIONS[eyesIdx]?.id ?? base.face.eyes;
  const mouth = MOUTH_OPTIONS[mouthIdx]?.id ?? base.face.mouth;
  const eyebrows = EYEBROW_OPTIONS[browsIdx]?.id ?? base.face.eyebrows;

  const useAssetTopDefaults =
    topAsset && topPrimaryCss === topAsset.defaultColors.primary.toUpperCase();
  const useAssetBottomDefaults =
    bottomAsset && bottomPrimaryCss === bottomAsset.defaultColors.primary.toUpperCase();
  const useDefaultShoes =
    shoesId === DEFAULT_CHARACTER_CONFIG.clothing.shoes.assetId &&
    shoesColor9 === defaultShoes9;

  base.baseModel = baseModel;
  base.headModel = headModel;
  base.proportions = { ...DEFAULT_BODY_PROPORTIONS };
  base.hair = {
    assetId: hairId,
    colors:
      hairColor9 === defaultHairColor9
        ? { ...DEFAULT_CHARACTER_CONFIG.hair.colors }
        : {
            primary: hairCss,
            secondary: shadeCssColor(hairCss, 0.78),
            accent: shadeCssColor(hairCss, 1.15),
            patternColor: shadeCssColor(hairCss, 0.65),
            pattern: 'solid',
          },
    transform: { ...DEFAULT_TRANSFORM },
  };
  base.clothing = {
    headwear: {
      assetId: headwearId,
      colors: {
        ...(headwearAsset?.defaultColors ?? base.clothing.headwear.colors),
        primary: headwearCss,
      },
      transform: { ...DEFAULT_TRANSFORM },
    },
    top: {
      assetId: topId,
      colors:
        topId === DEFAULT_CHARACTER_CONFIG.clothing.top.assetId && topPrimaryCss === defaultTopPrimary
          ? { ...DEFAULT_CHARACTER_CONFIG.clothing.top.colors }
          : useAssetTopDefaults
            ? { ...topAsset.defaultColors, primary: topPrimaryCss, secondary: topSecCss }
            : {
                primary: topPrimaryCss,
                secondary: topSecCss,
                accent: '#FFFFFF',
                patternColor: shadeCssColor(topPrimaryCss, 0.8),
                pattern: 'solid',
              },
      transform: { ...DEFAULT_TRANSFORM },
    },
    bottom: {
      assetId: bottomId,
      colors:
        bottomId === DEFAULT_CHARACTER_CONFIG.clothing.bottom.assetId &&
        bottomPrimaryCss === defaultBottomPrimary
          ? { ...DEFAULT_CHARACTER_CONFIG.clothing.bottom.colors }
          : useAssetBottomDefaults
            ? { ...bottomAsset.defaultColors, primary: bottomPrimaryCss }
            : {
                primary: bottomPrimaryCss,
                secondary: shadeCssColor(bottomPrimaryCss, 0.78),
                accent: shadeCssColor(bottomPrimaryCss, 1.35),
                patternColor: shadeCssColor(bottomPrimaryCss, 0.65),
                pattern: 'solid',
              },
      transform: { ...DEFAULT_TRANSFORM },
    },
    shoes: {
      assetId: shoesId,
      colors: useDefaultShoes
        ? { ...DEFAULT_CHARACTER_CONFIG.clothing.shoes.colors }
        : {
            ...(shoesAsset?.defaultColors ?? base.clothing.shoes.colors),
            primary: shoesCss,
            patternColor: shadeCssColor(shoesCss, 0.65),
          },
      transform: { ...DEFAULT_TRANSFORM },
    },
  };
  base.face = {
    ...base.face,
    eyes,
    mouth,
    eyebrows,
    eyeColor: EYE_DEFAULT_COLORS[eyes] ?? base.face.eyeColor,
  };
  base.accessories = hasGlasses ? ['acc_glasses'] : [];
  base.specialItems = [];

  return base;
}

/**
 * Strips heavy base64 textures/data URLs so full Studio CharacterConfig can be synced over WS/HTTP cleanly.
 */
export function sanitizeCompactCharacterConfig(cfg: CharacterConfig | null | undefined): CharacterConfig | undefined {
  if (!cfg) return undefined;
  const clone: CharacterConfig = JSON.parse(JSON.stringify(cfg));
  if (clone.headModel === 'custom_glb') clone.headModel = 'default';
  delete clone.customHead;
  if (clone.hair?.assetId === 'hair_custom_glb') clone.hair.assetId = 'hair_short';
  if (clone.hair) delete clone.hair.customGlb;

  const stripTex = (part?: { colors?: { customTextureDataUrl?: string }; shirtDecals?: { front?: { logoDataUrl?: string }; back?: { logoDataUrl?: string } } }) => {
    if (!part) return;
    if (part.colors) delete part.colors.customTextureDataUrl;
    if (part.shirtDecals?.front) delete part.shirtDecals.front.logoDataUrl;
    if (part.shirtDecals?.back) delete part.shirtDecals.back.logoDataUrl;
  };
  stripTex(clone.hair);
  stripTex(clone.clothing?.headwear);
  stripTex(clone.clothing?.top);
  stripTex(clone.clothing?.bottom);
  stripTex(clone.clothing?.shoes);
  stripTex(clone.signature);
  clone.specialItems = [];
  clone.specialCustomizations = {};
  return clone;
}

export function normalizeRemoteCharacterConfig(raw: unknown): CharacterConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const res = validateCharacterJSON(raw);
  if (!res.valid || !res.config) return undefined;
  return sanitizeCompactCharacterConfig(res.config);
}
