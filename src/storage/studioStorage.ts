import {
  BUILTIN_ASSETS,
  CHARACTER_PRESETS,
  DEFAULT_BODY_PROPORTIONS,
  DEFAULT_CHARACTER_CONFIG,
} from '@/src/assets/characters/catalog';
import { CharacterConfig, ModularAsset } from '@/src/types/character';

const SAVED_CHARS_KEY = 'kobicraft_saved_characters_v4';
const CUSTOM_ASSETS_KEY = 'kobicraft_custom_assets_v1';
const ACTIVE_CHAR_KEY = 'kobicraft_active_character_v4';

const KNOWN_PRESETS_KEY = 'kobicraft_known_presets_v1';
const REENABLE_IDLE_EXPR_KEY = 'kobicraft_idle_expr_reenabled_v1';

function migrateLegacyHijabCharacter(c: CharacterConfig, forceEnableIdleExpr = false): CharacterConfig {
  let next = c;
  if (c.characterId === 'preset_yaya_hijab' || c.name === 'Yaya Hijab Galaxy') {
    next = {
      ...next,
      characterId: c.characterId === 'preset_yaya_hijab' ? 'preset_nayla_hijab' : c.characterId,
      name: c.name === 'Yaya Hijab Galaxy' ? 'Nayla Hijab Galaxy' : c.name,
    };
  }
  if (next.clothing?.top?.assetId === 'top_yaya_tunic') {
    next = {
      ...next,
      clothing: {
        ...next.clothing,
        top: { ...next.clothing.top, assetId: 'top_modest_tunic' },
      },
    };
  }
  if (forceEnableIdleExpr && next.face && !next.face.randomIdleExpressions) {
    next = {
      ...next,
      face: { ...next.face, randomIdleExpressions: true },
    };
  }
  return next;
}

export function loadSavedCharacters(): CharacterConfig[] {
  try {
    const needsIdleReenable = !localStorage.getItem(REENABLE_IDLE_EXPR_KEY);
    if (needsIdleReenable) {
      localStorage.setItem(REENABLE_IDLE_EXPR_KEY, '1');
    }
    const raw = localStorage.getItem(SAVED_CHARS_KEY);
    if (!raw) {
      let seeded = [...CHARACTER_PRESETS];
      const legacy =
        localStorage.getItem('kobicraft_saved_characters_v3') ||
        localStorage.getItem('kobicraft_saved_characters_v2') ||
        localStorage.getItem('kobicraft_saved_characters_v1');
      if (legacy) {
        const parsedLegacy = JSON.parse(legacy);
        if (Array.isArray(parsedLegacy)) {
          const presetIds = new Set(CHARACTER_PRESETS.map((p) => p.characterId));
          const customOnes = parsedLegacy
            .map((c: CharacterConfig) => migrateLegacyHijabCharacter(c, needsIdleReenable))
            .filter((c: CharacterConfig) => c?.characterId && !presetIds.has(c.characterId));
          seeded = [...customOnes, ...CHARACTER_PRESETS];
        }
      }
      localStorage.setItem(SAVED_CHARS_KEY, JSON.stringify(seeded));
      localStorage.setItem(KNOWN_PRESETS_KEY, JSON.stringify(CHARACTER_PRESETS.map((p) => p.characterId)));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const migrated = parsed.map((item: CharacterConfig) => migrateLegacyHijabCharacter(item, needsIdleReenable));
      const changedByMigration = JSON.stringify(migrated) !== JSON.stringify(parsed);

      const knownRaw = localStorage.getItem(KNOWN_PRESETS_KEY);
      const knownList: string[] = knownRaw ? JSON.parse(knownRaw) : [];
      const knownSet = new Set<string>(
        knownList.map((id) => (id === 'preset_yaya_hijab' ? 'preset_nayla_hijab' : id)),
      );
      const existingIds = new Set(migrated.map((c: CharacterConfig) => c?.characterId));
      const newPresets = CHARACTER_PRESETS.filter(
        (p) => !existingIds.has(p.characterId) && !knownSet.has(p.characterId),
      );
      if (newPresets.length > 0 || changedByMigration) {
        const merged = [...migrated, ...newPresets];
        localStorage.setItem(SAVED_CHARS_KEY, JSON.stringify(merged));
        localStorage.setItem(KNOWN_PRESETS_KEY, JSON.stringify(CHARACTER_PRESETS.map((p) => p.characterId)));
        return merged;
      }
      if (!knownRaw) {
        localStorage.setItem(KNOWN_PRESETS_KEY, JSON.stringify(CHARACTER_PRESETS.map((p) => p.characterId)));
      }
      return migrated;
    }
  } catch {
    // fallback
  }
  return [...CHARACTER_PRESETS];
}

export function saveCharactersList(list: CharacterConfig[]) {
  localStorage.setItem(SAVED_CHARS_KEY, JSON.stringify(list));
}

export function loadActiveCharacter(): CharacterConfig {
  try {
    const needsActiveReenable = !localStorage.getItem('kobicraft_active_idle_expr_reenabled_v1');
    if (needsActiveReenable) {
      localStorage.setItem('kobicraft_active_idle_expr_reenabled_v1', '1');
    }
    const raw = localStorage.getItem(ACTIVE_CHAR_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.characterId && parsed.clothing && parsed.face) {
        const hydrated = migrateLegacyHijabCharacter({
          ...parsed,
          headModel:
            parsed.headModel === 'dummy13' || parsed.headModel === 'anime'
              ? 'anime'
              : (parsed.headModel ?? (parsed.baseModel === 'base_05' ? 'anime' : 'default')),
          proportions: {
            ...DEFAULT_BODY_PROPORTIONS,
            ...(parsed.proportions || {}),
            calves: parsed.proportions?.calves ?? parsed.proportions?.legs ?? DEFAULT_BODY_PROPORTIONS.calves,
          },
          face: {
            ...DEFAULT_CHARACTER_CONFIG.face,
            ...(parsed.face || {}),
          },
        }, needsActiveReenable);
        if (hydrated !== parsed) {
          localStorage.setItem(ACTIVE_CHAR_KEY, JSON.stringify(hydrated));
        }
        return hydrated;
      }
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_CHARACTER_CONFIG };
}

export function saveActiveCharacter(config: CharacterConfig) {
  localStorage.setItem(ACTIVE_CHAR_KEY, JSON.stringify(config));
}

export function loadAllAssets(): ModularAsset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_ASSETS_KEY);
    if (raw) {
      const custom: ModularAsset[] = JSON.parse(raw);
      if (Array.isArray(custom)) {
        const customMap = new Map(custom.map((c) => [c.id, c]));
        const merged = BUILTIN_ASSETS.map((b) => customMap.get(b.id) || b);
        const added = custom.filter((c) => !BUILTIN_ASSETS.some((b) => b.id === c.id));
        return [...merged, ...added];
      }
    }
  } catch {
    // ignore
  }
  return [...BUILTIN_ASSETS];
}

export function saveAssetOverrides(assets: ModularAsset[]) {
  // Store only modified built-ins + newly created custom assets to keep localStorage lean
  const builtinMap = new Map(BUILTIN_ASSETS.map((b) => [b.id, JSON.stringify(b)]));
  const diff = assets.filter((a) => {
    const orig = builtinMap.get(a.id);
    return !orig || orig !== JSON.stringify(a);
  });
  localStorage.setItem(CUSTOM_ASSETS_KEY, JSON.stringify(diff));
}

export function validateCharacterJSON(data: unknown): { valid: boolean; error?: string; config?: CharacterConfig } {
  if (!data || typeof data !== 'object') {
    return { valid: false, error: 'JSON root must be an object.' };
  }
  const obj = data as Record<string, unknown>;
  if (typeof obj.characterId !== 'string' || typeof obj.baseModel !== 'string') {
    return { valid: false, error: 'Missing required fields: characterId or baseModel.' };
  }
  if (!obj.face || typeof obj.face !== 'object') {
    return { valid: false, error: 'Missing face configuration object.' };
  }
  if (!obj.clothing || typeof obj.clothing !== 'object') {
    return { valid: false, error: 'Missing clothing configuration object.' };
  }

  // Merge safely with defaults so minimal Section-10 JSON imports also work seamlessly!
  const c = obj as Partial<CharacterConfig> & {
    clothing?: Record<string, unknown>;
    hair?: Record<string, unknown>;
  };

  const normalizeSlot = (
    raw: unknown,
    fallback: CharacterConfig['clothing']['top'],
  ): CharacterConfig['clothing']['top'] => {
    if (typeof raw === 'string') {
      return { ...fallback, assetId: raw };
    }
    if (raw && typeof raw === 'object') {
      const r = raw as Partial<CharacterConfig['clothing']['top']>;
      return {
        assetId: r.assetId || fallback.assetId,
        colors: r.colors || fallback.colors,
        transform: r.transform || fallback.transform,
        ...(r.shirtDecals ? { shirtDecals: r.shirtDecals } : {}),
        ...(r.finish ? { finish: r.finish } : {}),
        ...(r.customGlb ? { customGlb: r.customGlb } : {}),
      };
    }
    return fallback;
  };

  const normalized: CharacterConfig = {
    ...DEFAULT_CHARACTER_CONFIG,
    ...c,
    headModel:
      (c.headModel as string) === 'dummy13' || c.headModel === 'anime'
        ? 'anime'
        : (c.headModel ?? (c.baseModel === 'base_05' ? 'anime' : 'default')),
    proportions: {
      ...DEFAULT_BODY_PROPORTIONS,
      ...(c.proportions || {}),
      calves: c.proportions?.calves ?? c.proportions?.legs ?? DEFAULT_BODY_PROPORTIONS.calves,
    },
    face: {
      ...DEFAULT_CHARACTER_CONFIG.face,
      ...(c.face as Partial<CharacterConfig['face']>),
    },
    hair: normalizeSlot(c.hair, DEFAULT_CHARACTER_CONFIG.hair),
    clothing: {
      headwear: normalizeSlot(c.clothing?.headwear, DEFAULT_CHARACTER_CONFIG.clothing.headwear),
      top: normalizeSlot(c.clothing?.top, DEFAULT_CHARACTER_CONFIG.clothing.top),
      bottom: normalizeSlot(c.clothing?.bottom, DEFAULT_CHARACTER_CONFIG.clothing.bottom),
      shoes: normalizeSlot(c.clothing?.shoes, DEFAULT_CHARACTER_CONFIG.clothing.shoes),
    },
    accessories: Array.isArray(c.accessories) ? c.accessories : DEFAULT_CHARACTER_CONFIG.accessories,
    specialItems: Array.isArray(c.specialItems) ? c.specialItems : DEFAULT_CHARACTER_CONFIG.specialItems,
  };

  return { valid: true, config: normalized };
}
