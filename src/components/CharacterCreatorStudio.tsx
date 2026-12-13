import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  Edit3,
  FolderPlus,
  Image as ImageIcon,
  Move,
  Palette,
  Play,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  Shuffle,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AssetCategory,
  BodyProportions,
  CharacterAnimationId,
  CharacterAssetDef,
  CharacterConfigJSON,
  ClothingPatternId,
  DEFAULT_BODY_PROPORTIONS,
  DEFAULT_CHARACTER_CONFIG,
  EmotionId,
  MaterialFinish,
  SlotColorSet,
  cloneCharacterConfig,
  hexToRgb,
  normalizeHex,
  rgbToHex,
} from '../character/types';
import {
  ANIMATION_LIST,
  BASE_MODELS,
  BUILTIN_CHARACTER_PRESETS,
  CURATED_COLOR_SWATCHES,
  EMOTION_PRESETS,
  EYEBROW_STYLES,
  EYE_STYLES,
  HAIR_COLOR_SWATCHES,
  MOOD_OPTIONS,
  MOUTH_STYLES,
  PATTERN_OPTIONS,
  PERSONALITY_OPTIONS,
  SKIN_COLOR_SWATCHES,
  characterAssetLibrary,
} from '../character/assetLibrary';
import {
  SavedCharacterEntry,
  deleteCharacterSlot,
  duplicateCharacterSlot,
  exportAssetJSON,
  exportCharacterJSON,
  listSavedCharacters,
  renameCharacterSlot,
  saveCharacterSlot,
  validateAndNormalizeCharacterJSON,
  validateAndParseGLBFile,
  validateAndReadPngTexture,
} from '../character/characterIO';
import { IDLE_POSE_LABELS } from '../character/animationController';

export type StudioCameraPreset = 'front' | 'side' | 'back' | 'reset';
export type StudioBackgroundPreset = 'slate' | 'sky' | 'cream' | 'midnight';

interface CharacterCreatorStudioProps {
  config: CharacterConfigJSON;
  activeAnimation: CharacterAnimationId;
  activeIdlePose: string;
  triangleCount: number;
  materialCount: number;
  onChangeConfig: (next: CharacterConfigJSON) => void;
  onRandomize: () => void;
  onResetAppearance: () => void;
  onSetCameraPreset: (preset: StudioCameraPreset) => void;
  onSetControlMode: (mode: 'rotate' | 'pan') => void;
  onZoom: (factor: number) => void;
  onSetBackground: (bg: StudioBackgroundPreset) => void;
  onPlayAnimation: (anim: CharacterAnimationId) => void;
  onTriggerIdlePose: () => void;
  onSetEmotion: (emotion: EmotionId) => void;
  onExportGLB: () => Promise<void>;
  onCapturePreviewPNG: (download: boolean) => string | null;
  onClose: () => void;
}

type BottomTab = 'character' | 'face' | 'hair' | 'clothing' | 'accessories' | 'animation' | 'presets' | 'asset_editor';
type ClothingSubTab = 'headwear' | 'top' | 'bottom' | 'shoes';
type AccessorySubTab = 'accessories' | 'special';
type ColorChannel = 'primary' | 'secondary' | 'accent' | 'patternColor';

function AssetThumbnailSvg({ asset, accentHex }: { asset: CharacterAssetDef; accentHex?: string }) {
  if (asset.customThumbnailDataUrl) {
    return (
      <img
        src={asset.customThumbnailDataUrl}
        alt={asset.name}
        className="w-full h-12 object-contain rounded-md bg-slate-900/60"
      />
    );
  }
  const c1 = accentHex || asset.defaultColor || '#38BDF8';
  const c2 = asset.defaultSecondary || '#F8FAFC';
  const c3 = asset.defaultAccent || '#0F172A';

  return (
    <svg viewBox="0 0 64 44" className="w-full h-11 rounded-md bg-slate-950/60 border border-white/5">
      {asset.category === 'base' && (
        <g>
          <rect x="21" y="5" width="22" height="17" rx="5" fill={c1} />
          <rect x="23" y="23" width="18" height="12" rx="3" fill={c2} />
          <rect x="24" y="35" width="6" height="6" rx="1.5" fill="#1E293B" />
          <rect x="34" y="35" width="6" height="6" rx="1.5" fill="#1E293B" />
          <circle cx="28" cy="14" r="2" fill="#0F172A" />
          <circle cx="36" cy="14" r="2" fill="#0F172A" />
        </g>
      )}
      {asset.category === 'headwear' && (
        <g>
          {asset.id === 'hat_cat_hoodie' ? (
            <>
              <polygon points="18,15 22,5 28,15" fill={c1} />
              <polygon points="46,15 42,5 36,15" fill={c1} />
              <polygon points="20,14 22.5,8 25.5,14" fill={c2} />
              <polygon points="44,14 41.5,8 38.5,14" fill={c2} />
              <rect x="17" y="13" width="30" height="23" rx="6" fill={c1} />
              <rect x="21" y="19" width="22" height="14" rx="4" fill="#FBC99D" />
            </>
          ) : asset.id === 'hat_ushanka' ? (
            <>
              <rect x="15" y="18" width="8" height="18" rx="3" fill={c1} />
              <rect x="41" y="18" width="8" height="18" rx="3" fill={c1} />
              <rect x="18" y="10" width="28" height="18" rx="5" fill={c1} />
              <rect x="17" y="14" width="30" height="10" rx="3" fill={c2} />
              <polygon points="28,21 30,17 32,20 34,17 36,21" fill={c3} />
            </>
          ) : asset.id === 'hat_reverse_cap' ? (
            <>
              <rect x="18" y="14" width="28" height="15" rx="6" fill={c1} />
              <rect x="10" y="25" width="14" height="5" rx="2.5" fill={c1} />
              <rect x="25" y="22" width="14" height="5" rx="2" fill={c2} />
            </>
          ) : asset.id === 'hat_gentleman' ? (
            <>
              <rect x="20" y="11" width="24" height="15" rx="3" fill={c1} />
              <rect x="20" y="21" width="24" height="4" fill={c2} />
              <rect x="13" y="25" width="38" height="5" rx="2.5" fill={c1} />
            </>
          ) : asset.id === 'hat_street_beanie' ? (
            <>
              <rect x="19" y="10" width="26" height="16" rx="8" fill={c1} />
              <rect x="17" y="22" width="30" height="7" rx="3" fill={c2} />
            </>
          ) : (
            <>
              <rect x="18" y="14" width="28" height="15" rx="6" fill={c1} />
              <rect x="24" y="17" width="16" height="8" rx="2" fill={c2} />
              <rect x="16" y="27" width="36" height="5" rx="2.5" fill={c3} />
            </>
          )}
        </g>
      )}
      {asset.category === 'hair' && (
        <g>
          {asset.id === 'hair_ponytail' && (
            <path d="M44 13 Q56 12 53 33 Q47 31 45 20 Z" fill={c1} />
          )}
          {(asset.id === 'hair_twintails') && (
            <>
              <rect x="9" y="14" width="8" height="22" rx="3" fill={c1} />
              <rect x="47" y="14" width="8" height="22" rx="3" fill={c1} />
              <circle cx="15" cy="14" r="2.5" fill={c2} />
              <circle cx="49" cy="14" r="2.5" fill={c2} />
            </>
          )}
          {(asset.id === 'hair_twin_buns' || asset.id === 'hair_afro_puffs') && (
            <>
              <circle cx="15" cy="12" r={asset.id === 'hair_afro_puffs' ? '6.5' : '5'} fill={c1} />
              <circle cx="49" cy="12" r={asset.id === 'hair_afro_puffs' ? '6.5' : '5'} fill={c1} />
            </>
          )}
          {(asset.id === 'hair_braids' || asset.id === 'hair_dreadlocks') && (
            <>
              <rect x="12" y="19" width="6" height="18" rx="2.5" fill={c1} />
              <rect x="46" y="19" width="6" height="18" rx="2.5" fill={c1} />
              <rect x="12" y="27" width="6" height="3" rx="1" fill={c2} />
              <rect x="46" y="31" width="6" height="3" rx="1" fill={c3} />
            </>
          )}
          {(asset.id === 'hair_mohawk' || asset.id === 'hair_dino_spikes') && (
            <polygon points="27,11 32,2 37,11" fill={asset.id === 'hair_dino_spikes' ? c1 : c2} />
          )}
          {(asset.id === 'hair_spike' || asset.id === 'hair_wild_fire' || asset.id === 'hair_frost_icy' || asset.id === 'hair_anime_spikes' || asset.id === 'hair_frosted_tips') && (
            <polygon
              points="18,12 23,4 28,11 32,3 37,11 42,5 46,12"
              fill={asset.id === 'hair_wild_fire' || asset.id === 'hair_frosted_tips' ? c2 : c1}
            />
          )}
          {(asset.id === 'hair_samurai_topknot' || asset.id === 'hair_dreadlock_bun' || asset.id === 'hair_half_up_bun') && (
            <>
              <circle cx="32" cy="7" r="5" fill={c1} />
              <rect x="28" y="10" width="8" height="2" rx="1" fill={c2} />
            </>
          )}
          {asset.id === 'hair_golden_crown' && (
            <polygon points="23,11 25,4 29,9 32,3 35,9 39,4 41,11" fill="#FACC15" />
          )}
          {asset.id === 'hair_split_twotone' ? (
            <>
              <rect x="17" y="9" width="15" height="24" rx="4" fill={c1} />
              <rect x="32" y="9" width="15" height="24" rx="4" fill={c2} />
            </>
          ) : (
            <rect
              x={asset.id === 'hair_mohawk' || asset.id === 'hair_dino_spikes' ? '22' : '17'}
              y="9"
              width={asset.id === 'hair_mohawk' || asset.id === 'hair_dino_spikes' ? '20' : '30'}
              height={
                asset.id === 'hair_long' || asset.id === 'hair_half_up_bun' || asset.id === 'hair_classic_mullet' || asset.id === 'hair_wolf_cut'
                  ? '30'
                  : asset.id === 'hair_bob'
                    ? '27'
                    : '24'
              }
              rx={asset.id === 'hair_curly' || asset.id === 'hair_curly_fade' ? '11' : '6'}
              fill={c1}
            />
          )}
          <rect x="20" y="21" width="24" height="12" rx="4" fill="#FBC99D" />
          {asset.id === 'hair_headband' && (
            <>
              <rect x="17" y="17" width="30" height="4.5" fill="#F8FAFC" />
              <rect x="17" y="18.5" width="30" height="1.5" fill="#EF4444" />
            </>
          )}
          {asset.id === 'hair_bandana' && (
            <rect x="17" y="17" width="30" height="4.5" fill={c2} />
          )}
          {(asset.id === 'hair_headphones_sport' || asset.id === 'hair_tech_mecha') && (
            <>
              <rect x="13" y="20" width="5" height="10" rx="2" fill={c3} />
              <rect x="46" y="20" width="5" height="10" rx="2" fill={c3} />
              <circle cx="15.5" cy="25" r="1.5" fill={c2} />
              <circle cx="48.5" cy="25" r="1.5" fill={c2} />
            </>
          )}
          {asset.id === 'hair_cyber_glow' && (
            <>
              <rect x="33" y="10" width="9" height="4" rx="1" fill={c2} />
              <rect x="22" y="11" width="8" height="3" rx="1" fill={c3} />
            </>
          )}
          {asset.id !== 'hair_split_twotone' && asset.id !== 'hair_headband' && asset.id !== 'hair_bandana' && (
            <>
              <rect x="20" y="12" width="8" height={asset.id === 'hair_short' || asset.id === 'hair_undercut' || asset.id === 'hair_caesar' ? '7' : '11'} rx="2.5" fill={c2} />
              <rect x="34" y="12" width="9" height={asset.id === 'hair_short' || asset.id === 'hair_undercut' || asset.id === 'hair_caesar' ? '7' : '10'} rx="2.5" fill={c2} />
            </>
          )}
        </g>
      )}
      {asset.category === 'top' && (
        <g>
          <rect x="12" y="10" width="40" height="12" rx="4" fill={c1} />
          <rect x="19" y="10" width="26" height="27" rx="4" fill={c1} />
          <rect x="27" y="10" width="10" height="27" rx="1" fill={c2} />
          <rect x="25" y="10" width="2" height="27" fill={c3} />
          <rect x="37" y="10" width="2" height="27" fill={c3} />
        </g>
      )}
      {asset.category === 'bottom' && (
        <g>
          <rect x="20" y="8" width="24" height="10" rx="2" fill={c1} />
          <rect x="20" y="16" width="10" height="20" rx="2.5" fill={c1} />
          <rect x="34" y="16" width="10" height="20" rx="2.5" fill={c1} />
          <rect x="20" y="32" width="10" height="4" rx="1" fill={c2} />
          <rect x="34" y="32" width="10" height="4" rx="1" fill={c2} />
        </g>
      )}
      {asset.category === 'shoes' && (
        <g>
          <rect x="16" y="17" width="30" height="13" rx="4" fill={c1} />
          <rect x="38" y="21" width="10" height="9" rx="3" fill={c2} />
          <rect x="15" y="28" width="34" height="6" rx="2.5" fill={c2} />
        </g>
      )}
      {asset.category === 'accessories' && (
        <g>
          <rect x="20" y="9" width="24" height="26" rx="6" fill={c1} />
          <rect x="24" y="21" width="16" height="10" rx="3" fill={c2} />
          <circle cx="32" cy="17" r="3" fill={c3} />
        </g>
      )}
      {asset.category === 'special' && (
        <g>
          <circle cx="32" cy="22" r="11" fill={c1} opacity="0.9" />
          <ellipse cx="32" cy="22" rx="20" ry="6" fill="none" stroke={c2} strokeWidth="2.5" />
          <circle cx="46" cy="13" r="3" fill={c2} />
        </g>
      )}
      {asset.category === 'signature' && (
        <g>
          <polygon points="32,7 45,22 32,37 19,22" fill={c1} />
          <circle cx="32" cy="22" r="5" fill={c2} />
        </g>
      )}
    </svg>
  );
}

export default function CharacterCreatorStudio({
  config,
  activeAnimation,
  activeIdlePose,
  triangleCount,
  materialCount,
  onChangeConfig,
  onRandomize,
  onResetAppearance,
  onSetCameraPreset,
  onSetControlMode,
  onZoom,
  onSetBackground,
  onPlayAnimation,
  onTriggerIdlePose,
  onSetEmotion,
  onExportGLB,
  onCapturePreviewPNG,
  onClose,
}: CharacterCreatorStudioProps) {
  const [bottomTab, setBottomTab] = useState<BottomTab>('clothing');
  const [clothingSubTab, setClothingSubTab] = useState<ClothingSubTab>('top');
  const [accessorySubTab, setAccessorySubTab] = useState<AccessorySubTab>('accessories');
  const [searchQuery, setSearchQuery] = useState('');
  const [controlMode, setControlMode] = useState<'rotate' | 'pan'>('rotate');
  const [bgPreset, setBgPreset] = useState<StudioBackgroundPreset>('slate');
  const [colorChannel, setColorChannel] = useState<ColorChannel>('primary');
  const [hexDraft, setHexDraft] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [savedList, setSavedList] = useState<SavedCharacterEntry[]>(() => listSavedCharacters());
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Asset Editor State
  const [assetVersionTick, setAssetVersionTick] = useState(0);
  const [editorCategoryFilter, setEditorCategoryFilter] = useState<AssetCategory | 'all'>('all');
  const [selectedEditorAssetId, setSelectedEditorAssetId] = useState<string>('top_hoodie');
  const [mobilePanel, setMobilePanel] = useState<'none' | 'left' | 'right'>('none');

  const jsonInputRef = useRef<HTMLInputElement>(null);
  const glbInputRef = useRef<HTMLInputElement>(null);
  const pngInputRef = useRef<HTMLInputElement>(null);
  const assetJsonInputRef = useRef<HTMLInputElement>(null);

  const flashStatus = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 3400);
  };

  // Resolve active color slot for the right-hand inspector
  const activeColorSlotKey: keyof CharacterConfigJSON['colors'] = useMemo(() => {
    if (bottomTab === 'clothing') return clothingSubTab;
    if (bottomTab === 'accessories') return accessorySubTab === 'special' ? 'special' : 'accessories';
    return 'top';
  }, [bottomTab, clothingSubTab, accessorySubTab]);

  const currentColorValue = useMemo(() => {
    if (bottomTab === 'character') return config.skinColor;
    if (bottomTab === 'hair') return colorChannel === 'secondary' ? config.hair.secondaryColor : config.hair.color;
    if (bottomTab === 'face') {
      if (colorChannel === 'accent') return config.face.lipColor || '#141824';
      return colorChannel === 'secondary' ? config.face.blushColor : config.face.eyeColor;
    }
    const slotSet = config.colors[activeColorSlotKey];
    return slotSet[colorChannel] || slotSet.primary;
  }, [bottomTab, config, colorChannel, activeColorSlotKey]);

  const rgbVal = useMemo(() => hexToRgb(currentColorValue), [currentColorValue]);

  const updateCurrentColor = (hex: string) => {
    const clean = normalizeHex(hex, currentColorValue);
    const next = cloneCharacterConfig(config);
    if (bottomTab === 'character') {
      next.skinColor = clean;
    } else if (bottomTab === 'hair') {
      if (colorChannel === 'secondary') next.hair.secondaryColor = clean;
      else next.hair.color = clean;
    } else if (bottomTab === 'face') {
      if (colorChannel === 'accent') next.face.lipColor = clean;
      else if (colorChannel === 'secondary') next.face.blushColor = clean;
      else next.face.eyeColor = clean;
    } else {
      next.colors[activeColorSlotKey][colorChannel] = clean;
    }
    onChangeConfig(next);
  };

  const updateSlotPattern = (pattern: ClothingPatternId) => {
    const next = cloneCharacterConfig(config);
    next.colors[activeColorSlotKey].pattern = pattern;
    onChangeConfig(next);
  };

  const updateSlotMaterial = (material: MaterialFinish) => {
    const next = cloneCharacterConfig(config);
    next.colors[activeColorSlotKey].material = material;
    onChangeConfig(next);
  };

  const bodyProportions: BodyProportions = config.bodyProportions || DEFAULT_BODY_PROPORTIONS;

  const updateBodyProportion = (key: keyof BodyProportions, value: number) => {
    const next = cloneCharacterConfig(config);
    next.bodyProportions = {
      ...DEFAULT_BODY_PROPORTIONS,
      ...(next.bodyProportions || {}),
      [key]: value,
    };
    onChangeConfig(next);
  };

  const resetBodyProportions = () => {
    const next = cloneCharacterConfig(config);
    next.bodyProportions = { ...DEFAULT_BODY_PROPORTIONS };
    onChangeConfig(next);
  };

  const allAssets = useMemo(() => {
    void assetVersionTick;
    return characterAssetLibrary.getAllAssets();
  }, [assetVersionTick]);

  const filteredLeftAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list: CharacterAssetDef[] = [];
    if (bottomTab === 'character') list = allAssets.filter((a) => a.category === 'base');
    else if (bottomTab === 'hair') list = allAssets.filter((a) => a.category === 'hair');
    else if (bottomTab === 'clothing') list = allAssets.filter((a) => a.category === clothingSubTab);
    else if (bottomTab === 'accessories') list = allAssets.filter((a) => a.category === accessorySubTab);
    else if (bottomTab === 'asset_editor') {
      list = editorCategoryFilter === 'all' ? allAssets : allAssets.filter((a) => a.category === editorCategoryFilter);
    }
    if (!q) return list;
    return list.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.nameEn.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [allAssets, bottomTab, clothingSubTab, accessorySubTab, editorCategoryFilter, searchQuery]);

  const selectedEditorAsset = useMemo(
    () => allAssets.find((a) => a.id === selectedEditorAssetId) || allAssets[0],
    [allAssets, selectedEditorAssetId]
  );

  const handleEquipAsset = (asset: CharacterAssetDef) => {
    const next = cloneCharacterConfig(config);
    if (asset.category === 'base') {
      next.baseModel = asset.id as CharacterConfigJSON['baseModel'];
      if (asset.id === 'base_04') {
        next.skinColor = '#CBD5E1';
        next.face.eyes = 'eyes_robot';
        next.face.eyeColor = '#38BDF8';
      }
    } else if (asset.category === 'hair') {
      const specialColorHairIds = new Set([
        'hair_split_twotone',
        'hair_cyber_glow',
        'hair_wild_fire',
        'hair_dino_spikes',
        'hair_frosted_tips',
        'hair_golden_crown',
        'hair_frost_icy',
        'hair_tech_mecha',
      ]);
      const specialHexPool = new Set(['#DC2626', '#22C55E', '#7DD3FC', '#FACC15', '#334155', '#FDE68A', '#F8FAFC', '#22D3EE']);
      const prevHairId = next.hair.assetId;
      next.hair.assetId = asset.id;

      // Apply iconic preset colors when equipping themed hairstyles, or restore natural tone when leaving one
      if (specialColorHairIds.has(asset.id)) {
        next.hair.color = asset.defaultColor;
        next.hair.secondaryColor = asset.defaultSecondary || asset.defaultColor;
      } else if (specialColorHairIds.has(prevHairId) || specialHexPool.has(next.hair.color.toUpperCase())) {
        next.hair.color = asset.defaultColor;
        next.hair.secondaryColor = asset.defaultSecondary || asset.defaultColor;
      }

      // Automatically remove blocking hat when selecting expressive/crown/headgear hairstyles so they display clearly
      const autoClearHatIds = new Set([
        'hair_split_twotone',
        'hair_cyber_glow',
        'hair_wild_fire',
        'hair_afro_puffs',
        'hair_dino_spikes',
        'hair_frosted_tips',
        'hair_samurai_topknot',
        'hair_golden_crown',
        'hair_curly_fade',
        'hair_headphones_sport',
        'hair_dreadlock_bun',
        'hair_tech_mecha',
        'hair_frost_icy',
        'hair_anime_spikes',
        'hair_headband',
        'hair_half_up_bun',
        'hair_bandana',
        'hair_futuristic',
        'hair_mohawk',
        'hair_spike',
      ]);
      if (autoClearHatIds.has(asset.id)) {
        next.clothing.headwear = 'none';
      }
    } else if (asset.category === 'headwear') {
      next.clothing.headwear = asset.id;
      const styledHats = new Set([
        'hat_cat_hoodie',
        'hat_ushanka',
        'hat_reverse_cap',
        'hat_gentleman',
        'hat_street_beanie',
      ]);
      if (styledHats.has(asset.id)) {
        next.colors.headwear = {
          ...next.colors.headwear,
          primary: asset.defaultColor,
          secondary: asset.defaultSecondary || next.colors.headwear.secondary,
          accent: asset.defaultAccent || next.colors.headwear.accent,
        };
      }
    } else if (asset.category === 'top') {
      next.clothing.top = asset.id;
    } else if (asset.category === 'bottom') {
      next.clothing.bottom = asset.id;
    } else if (asset.category === 'shoes') {
      next.clothing.shoes = asset.id;
    } else if (asset.category === 'accessories') {
      if (next.accessories.includes(asset.id)) {
        next.accessories = next.accessories.filter((id) => id !== asset.id);
      } else {
        next.accessories = [...next.accessories, asset.id];
      }
    } else if (asset.category === 'special') {
      next.specialItem = asset.id;
    } else if (asset.category === 'signature') {
      next.signatureDetail = asset.id as CharacterConfigJSON['signatureDetail'];
    }
    onChangeConfig(next);
  };

  const isAssetEquipped = (asset: CharacterAssetDef): boolean => {
    if (asset.category === 'base') return config.baseModel === asset.id;
    if (asset.category === 'hair') return config.hair.assetId === asset.id;
    if (asset.category === 'headwear') return config.clothing.headwear === asset.id;
    if (asset.category === 'top') return config.clothing.top === asset.id;
    if (asset.category === 'bottom') return config.clothing.bottom === asset.id;
    if (asset.category === 'shoes') return config.clothing.shoes === asset.id;
    if (asset.category === 'accessories') return config.accessories.includes(asset.id);
    if (asset.category === 'special') return config.specialItem === asset.id;
    if (asset.category === 'signature') return config.signatureDetail === asset.id;
    return false;
  };

  const handleSaveCurrentCharacter = () => {
    const thumb = onCapturePreviewPNG(false) || undefined;
    const saved = saveCharacterSlot(config, thumb);
    setSavedList(listSavedCharacters());
    flashStatus(`Tersimpan: ${saved.name}`);
  };

  const handleImportCharacterJSON = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = validateAndNormalizeCharacterJSON(parsed);
      if (!res.valid || !res.config) {
        flashStatus(res.error || 'File JSON karakter tidak valid.');
        return;
      }
      onChangeConfig(res.config);
      saveCharacterSlot(res.config);
      setSavedList(listSavedCharacters());
      flashStatus(`Karakter "${res.config.name}" berhasil diimpor!`);
    } catch {
      flashStatus('Gagal membaca file JSON karakter.');
    }
  };

  const handleImportGLBAsset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await validateAndParseGLBFile(file);
    if (!res.valid || !res.dataUrl) {
      flashStatus(res.error || 'Impor GLB gagal.');
      return;
    }
    const cleanId = `custom_glb_${Date.now()}`;
    const cat: AssetCategory = editorCategoryFilter === 'all' ? 'headwear' : editorCategoryFilter;
    const created = characterAssetLibrary.addOrUpdateCustomAsset({
      id: cleanId,
      name: file.name.replace(/\.(glb|gltf)$/i, ''),
      nameEn: file.name.replace(/\.(glb|gltf)$/i, ''),
      category: cat,
      slot: cat === 'headwear' ? 'head_top' : cat === 'top' ? 'torso' : 'back',
      modelPath: `/assets/characters/custom/${file.name}`,
      material: 'matte',
      defaultColor: '#38BDF8',
      size: { x: 0.7, y: 0.7, z: 0.7 },
      offset: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: 1,
      unlocked: true,
      rarity: 'Signature',
      version: '1.0.0',
      isCustom: true,
      customGlbDataUrl: res.dataUrl,
    });
    setAssetVersionTick((t) => t + 1);
    setSelectedEditorAssetId(created.id);
    flashStatus(`Impor GLB sukses (${res.triangleCount} tris · ${res.materialCount} mat).`);
  };

  const handleImportPngTexture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await validateAndReadPngTexture(file);
    if (!res.valid || !res.dataUrl) {
      flashStatus(res.error || 'Impor PNG gagal.');
      return;
    }
    const next = cloneCharacterConfig(config);
    next.customTextureMap = { ...(next.customTextureMap || {}), top: res.dataUrl };
    onChangeConfig(next);
    if (selectedEditorAsset) {
      characterAssetLibrary.updateBuiltinOverride(selectedEditorAsset.id, {
        customTextureDataUrl: res.dataUrl,
      });
      setAssetVersionTick((t) => t + 1);
    }
    flashStatus(`Tekstur PNG (${res.width}x${res.height}) diterapkan ke pakaian!`);
  };

  const handleImportAssetJSON = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Partial<CharacterAssetDef>;
      if (!parsed.id || !parsed.name || !parsed.category) {
        flashStatus('JSON asset harus memiliki id, name, dan category.');
        return;
      }
      const added = characterAssetLibrary.addOrUpdateCustomAsset({
        id: parsed.id,
        name: parsed.name,
        nameEn: parsed.nameEn || parsed.name,
        category: parsed.category,
        slot: parsed.slot || 'torso',
        modelPath: parsed.modelPath || `/assets/characters/custom/${parsed.id}.glb`,
        material: parsed.material || 'matte',
        defaultColor: normalizeHex(parsed.defaultColor || '#38BDF8'),
        size: parsed.size || { x: 0.7, y: 0.7, z: 0.7 },
        offset: parsed.offset || { x: 0, y: 0, z: 0 },
        rotation: parsed.rotation || { x: 0, y: 0, z: 0 },
        scale: parsed.scale || 1,
        unlocked: true,
        rarity: parsed.rarity || 'Rare',
        version: parsed.version || '1.0.0',
        isCustom: true,
      });
      setAssetVersionTick((t) => t + 1);
      setSelectedEditorAssetId(added.id);
      flashStatus(`Konfigurasi asset "${added.name}" diimpor!`);
    } catch {
      flashStatus('File JSON asset tidak valid.');
    }
  };

  const handleAddNewAsset = () => {
    const cat: AssetCategory = editorCategoryFilter === 'all' ? 'accessories' : editorCategoryFilter;
    const newId = `asset_${Date.now()}`;
    const created = characterAssetLibrary.addOrUpdateCustomAsset({
      id: newId,
      name: 'Asset Baru',
      nameEn: 'New Asset',
      category: cat,
      slot: cat === 'headwear' ? 'head_top' : cat === 'top' ? 'torso' : 'back',
      modelPath: `/assets/characters/custom/${newId}.glb`,
      material: 'satin',
      defaultColor: '#38BDF8',
      defaultSecondary: '#FACC15',
      size: { x: 0.6, y: 0.6, z: 0.6 },
      offset: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: 1,
      unlocked: true,
      rarity: 'Rare',
      version: '1.0.0',
      isCustom: true,
    });
    setAssetVersionTick((t) => t + 1);
    setSelectedEditorAssetId(created.id);
    flashStatus('Asset baru ditambahkan ke library.');
  };

  const updateSelectedEditorAsset = (patch: Partial<CharacterAssetDef>) => {
    if (!selectedEditorAsset) return;
    characterAssetLibrary.updateBuiltinOverride(selectedEditorAsset.id, patch);
    setAssetVersionTick((t) => t + 1);
    // Trigger live 3D rebuild
    onChangeConfig(cloneCharacterConfig(config));
  };

  const handleExportGLBClick = async () => {
    try {
      await onExportGLB();
      flashStatus('Model 3D .GLB berhasil diekspor!');
    } catch {
      flashStatus('Gagal mengekspor file GLB.');
    }
  };

  const handleSetBg = (bg: StudioBackgroundPreset) => {
    setBgPreset(bg);
    onSetBackground(bg);
  };

  const BOTTOM_TABS: { id: BottomTab; label: string }[] = [
    { id: 'character', label: 'Character' },
    { id: 'face', label: 'Face' },
    { id: 'hair', label: 'Hair' },
    { id: 'clothing', label: 'Clothing' },
    { id: 'accessories', label: 'Accessories' },
    { id: 'animation', label: 'Animation' },
    { id: 'presets', label: 'Presets' },
    { id: 'asset_editor', label: 'Asset Editor' },
  ];

  const renderLeftPanelContent = () => (
    <div className="flex flex-col h-full">
      {/* Left Header + Search */}
      <div className="p-3 border-b border-white/10 space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold font-display text-white tracking-wide">
              {bottomTab === 'asset_editor'
                ? 'Asset Library Manager'
                : bottomTab === 'face'
                  ? 'Wajah & 16 Ekspresi'
                  : bottomTab === 'animation'
                    ? 'Animasi & Pose Idle'
                    : bottomTab === 'presets'
                      ? 'Preset & Karakter Tersimpan'
                      : 'Katalog Asset Modular'}
            </div>
            <div className="text-[11px] text-slate-400 font-mono-num">
              {triangleCount} tris · {materialCount} mat · {allAssets.length} asset
            </div>
          </div>
          {bottomTab === 'asset_editor' && (
            <button
              type="button"
              onClick={handleAddNewAsset}
              className="px-2.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Baru</span>
            </button>
          )}
        </div>

        {(bottomTab === 'clothing' || bottomTab === 'accessories' || bottomTab === 'hair' || bottomTab === 'character' || bottomTab === 'asset_editor') && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari asset modular..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
            />
          </div>
        )}

        {/* Sub-category filter bar for Clothing / Accessories / Asset Editor */}
        {bottomTab === 'clothing' && (
          <div className="grid grid-cols-4 gap-1 bg-slate-950 p-1 rounded-lg">
            {(
              [
                { id: 'headwear', label: 'Topi' },
                { id: 'top', label: 'Atasan' },
                { id: 'bottom', label: 'Bawahan' },
                { id: 'shoes', label: 'Sepatu' },
              ] as { id: ClothingSubTab; label: string }[]
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setClothingSubTab(sub.id)}
                className={`py-1.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  clothingSubTab === sub.id
                    ? 'bg-sky-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>
        )}

        {bottomTab === 'accessories' && (
          <div className="grid grid-cols-2 gap-1 bg-slate-950 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setAccessorySubTab('accessories')}
              className={`py-1.5 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                accessorySubTab === 'accessories' ? 'bg-sky-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              Aksesori ({config.accessories.length})
            </button>
            <button
              type="button"
              onClick={() => setAccessorySubTab('special')}
              className={`py-1.5 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                accessorySubTab === 'special' ? 'bg-amber-400 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              Item Khusus
            </button>
          </div>
        )}

        {bottomTab === 'asset_editor' && (
          <select
            value={editorCategoryFilter}
            onChange={(e) => setEditorCategoryFilter(e.target.value as AssetCategory | 'all')}
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-sky-400"
          >
            <option value="all">Semua Kategori ({allAssets.length})</option>
            <option value="base">Base Character</option>
            <option value="headwear">Headwear</option>
            <option value="hair">Hair</option>
            <option value="top">Top Clothing</option>
            <option value="bottom">Bottom Clothing</option>
            <option value="shoes">Footwear</option>
            <option value="accessories">Accessories</option>
            <option value="special">Special Items</option>
            <option value="signature">Signature Details</option>
          </select>
        )}
      </div>

      {/* Left Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* CHARACTER TAB: Base Models + Personality + Mood + Signature Detail */}
        {bottomTab === 'character' && (
          <>
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">Model Dasar Original ({BASE_MODELS.length})</div>
              <div className="grid grid-cols-2 gap-2">
                {filteredLeftAssets.map((asset) => {
                  const active = isAssetEquipped(asset);
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => handleEquipAsset(asset)}
                      className={`p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                        active ? 'bg-sky-500/15 border-sky-400 text-white' : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <AssetThumbnailSvg asset={asset} />
                      <div className="text-xs font-semibold mt-1.5 truncate">{asset.name}</div>
                      <div className="text-[10px] text-slate-400 truncate">{asset.rarity} · {asset.version}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <div className="text-[11px] font-semibold text-slate-300">Kepribadian (Memengaruhi Idle)</div>
              <div className="grid grid-cols-2 gap-1.5">
                {PERSONALITY_OPTIONS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onChangeConfig({ ...cloneCharacterConfig(config), personality: p.id })}
                    className={`px-2.5 py-2 rounded-lg border text-left cursor-pointer transition-colors ${
                      config.personality === p.id
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                        : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="text-xs font-semibold">{p.label}</div>
                    <div className="text-[10px] text-slate-400 line-clamp-1">{p.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <div className="text-[11px] font-semibold text-slate-300">Mood Karakter</div>
              <div className="grid grid-cols-3 gap-1.5">
                {MOOD_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      const next = cloneCharacterConfig(config);
                      next.mood = m.id;
                      onChangeConfig(next);
                      onSetEmotion(m.emotion);
                    }}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                      config.mood === m.id
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <div className="text-[11px] font-semibold text-slate-300">Detail Khas (Signature Detail)</div>
              <div className="space-y-1.5">
                {characterAssetLibrary.getAssetsByCategory('signature').map((sig) => {
                  const active = config.signatureDetail === sig.id;
                  return (
                    <button
                      key={sig.id}
                      type="button"
                      onClick={() => handleEquipAsset(sig)}
                      className={`w-full px-2.5 py-2 rounded-lg border flex items-center justify-between text-left cursor-pointer ${
                        active
                          ? 'bg-sky-500/15 border-sky-400 text-white'
                          : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span className="text-xs font-medium">{sig.name}</span>
                      {active && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* FACE TAB: 16 Emotions + 10 Eyes + 5 Brows + 10 Mouths */}
        {bottomTab === 'face' && (
          <>
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">Preset Ekspresi (16 Emosi)</div>
              <div className="grid grid-cols-2 gap-1.5">
                {EMOTION_PRESETS.map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    onClick={() => {
                      const next = cloneCharacterConfig(config);
                      next.face.emotion = em.id;
                      next.face.eyes = em.eyes;
                      next.face.eyebrows = em.eyebrows;
                      next.face.mouth = em.mouth;
                      onChangeConfig(next);
                      onSetEmotion(em.id);
                    }}
                    className={`px-2.5 py-2 rounded-lg border text-xs font-semibold text-left cursor-pointer transition-colors ${
                      config.face.emotion === em.id
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                        : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {em.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <div className="text-[11px] font-semibold text-slate-300">Bentuk Mata ({EYE_STYLES.length})</div>
              <div className="grid grid-cols-2 gap-1.5">
                {EYE_STYLES.map((eye) => (
                  <button
                    key={eye.id}
                    type="button"
                    onClick={() => {
                      const next = cloneCharacterConfig(config);
                      next.face.eyes = eye.id;
                      onChangeConfig(next);
                    }}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium text-left cursor-pointer ${
                      config.face.eyes === eye.id
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {eye.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <div className="text-[11px] font-semibold text-slate-300">Bentuk Alis ({EYEBROW_STYLES.length})</div>
              <div className="grid grid-cols-3 gap-1.5">
                {EYEBROW_STYLES.map((br) => (
                  <button
                    key={br.id}
                    type="button"
                    onClick={() => {
                      const next = cloneCharacterConfig(config);
                      next.face.eyebrows = br.id;
                      onChangeConfig(next);
                    }}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                      config.face.eyebrows === br.id
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {br.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <div className="text-[11px] font-semibold text-slate-300">Bentuk Mulut ({MOUTH_STYLES.length})</div>
              <div className="grid grid-cols-2 gap-1.5">
                {MOUTH_STYLES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      const next = cloneCharacterConfig(config);
                      next.face.mouth = m.id;
                      onChangeConfig(next);
                    }}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium text-left cursor-pointer ${
                      config.face.mouth === m.id
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* HAIR / CLOTHING / ACCESSORIES ASSET GRID */}
        {(bottomTab === 'hair' || bottomTab === 'clothing' || bottomTab === 'accessories') && (
          <div className="space-y-3">
            {bottomTab === 'hair' && config.clothing.headwear !== 'none' && (
              <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-400/30 text-[11px] text-amber-200">
                <span className="truncate">Topi aktif menutupi atas rambut</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = cloneCharacterConfig(config);
                    next.clothing.headwear = 'none';
                    onChangeConfig(next);
                  }}
                  className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-bold text-[10px] shrink-0 cursor-pointer hover:bg-amber-300"
                >
                  Lepas Topi
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {filteredLeftAssets.map((asset) => {
                const active = isAssetEquipped(asset);
                return (
                  <button
                    key={`${asset.category}_${asset.id}`}
                    type="button"
                    onClick={() => handleEquipAsset(asset)}
                    className={`p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                      active ? 'bg-sky-500/15 border-sky-400 text-white' : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <AssetThumbnailSvg asset={asset} />
                    <div className="text-xs font-semibold mt-1.5 truncate">{asset.name}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {asset.rarity} · {asset.living ? 'Hidup' : asset.slot}
                    </div>
                  </button>
                );
              })}
            </div>

            {bottomTab === 'hair' && !searchQuery.trim() && (
              <div className="pt-2 border-t border-white/10 space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-300">Gaya Rambut + Topi & Hoodie</div>
                <div className="grid grid-cols-2 gap-2">
                  {allAssets
                    .filter((a) =>
                      a.category === 'headwear' &&
                      ['hat_casual', 'hat_cat_hoodie', 'hat_ushanka', 'hat_reverse_cap', 'hat_gentleman', 'hat_street_beanie'].includes(a.id)
                    )
                    .map((hat) => {
                      const active = config.clothing.headwear === hat.id;
                      return (
                        <button
                          key={`hair_hat_${hat.id}`}
                          type="button"
                          onClick={() => {
                            const next = cloneCharacterConfig(config);
                            next.clothing.headwear = hat.id;
                            next.hair.assetId = hat.id === 'hat_gentleman' ? 'hair_side' : 'hair_bangs';
                            next.hair.color = '#6B3E26';
                            next.hair.secondaryColor = '#8B5434';
                            next.colors.headwear = {
                              ...next.colors.headwear,
                              primary: hat.defaultColor,
                              secondary: hat.defaultSecondary || next.colors.headwear.secondary,
                              accent: hat.defaultAccent || next.colors.headwear.accent,
                            };
                            onChangeConfig(next);
                          }}
                          className={`p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                            active ? 'bg-sky-500/15 border-sky-400 text-white' : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <AssetThumbnailSvg asset={hat} />
                          <div className="text-xs font-semibold mt-1.5 truncate">{hat.name}</div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {hat.rarity} · Topi + Rambut
                          </div>
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ANIMATION TAB */}
        {bottomTab === 'animation' && (
          <>
            <div className="p-2.5 rounded-xl bg-slate-950/80 border border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Pose Otomatis 5 Detik</span>
                <span className="text-[11px] text-sky-300 font-medium">
                  {IDLE_POSE_LABELS[activeIdlePose as keyof typeof IDLE_POSE_LABELS] || 'Standar'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Saat diam 5 detik, karakter otomatis menguap, peregangan, memasukkan tangan ke saku, merapikan rambut, atau melihat sekitar.
              </p>
              <button
                type="button"
                onClick={onTriggerIdlePose}
                className="w-full py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Coba Pose Idle Acak Sekarang</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">14 Animasi Dasar Game</div>
              <div className="grid grid-cols-2 gap-1.5">
                {ANIMATION_LIST.map((anim) => (
                  <button
                    key={anim.id}
                    type="button"
                    onClick={() => onPlayAnimation(anim.id)}
                    className={`px-2.5 py-2 rounded-lg border text-left flex items-center justify-between cursor-pointer ${
                      activeAnimation === anim.id
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span className="text-xs font-medium truncate">{anim.label}</span>
                    <Play className="w-3 h-3 shrink-0 text-sky-400" />
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* PRESETS & SAVED CHARACTERS TAB */}
        {bottomTab === 'presets' && (
          <>
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">Kostum Preset Original ({BUILTIN_CHARACTER_PRESETS.length})</div>
              <div className="space-y-1.5">
                {BUILTIN_CHARACTER_PRESETS.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => {
                      onChangeConfig(cloneCharacterConfig(pr.config));
                      flashStatus(`Preset "${pr.name}" diterapkan.`);
                    }}
                    className="w-full p-2.5 rounded-xl bg-slate-950/70 border border-white/10 hover:border-sky-400/60 text-left cursor-pointer flex items-center gap-2.5"
                  >
                    <div className="flex flex-col gap-1 shrink-0">
                      <span className="w-5 h-5 rounded-md border border-white/20" style={{ backgroundColor: pr.config.colors.top.primary }} />
                      <span className="w-5 h-2 rounded-sm border border-white/20" style={{ backgroundColor: pr.config.colors.bottom.primary }} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{pr.name}</div>
                      <div className="text-[10px] text-slate-400 truncate">{pr.tagline}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300">Karakter Tersimpan ({savedList.length})</span>
                <button
                  type="button"
                  onClick={handleSaveCurrentCharacter}
                  className="px-2 py-1 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Save className="w-3 h-3" />
                  <span>Simpan</span>
                </button>
              </div>

              {savedList.length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-950/60 border border-white/10 text-[11px] text-slate-400 text-center">
                  Belum ada karakter tersimpan. Klik Simpan untuk menyimpan karakter aktif ke koleksi.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {savedList.map((entry) => (
                    <div
                      key={entry.id}
                      className="p-2 rounded-xl bg-slate-950/80 border border-white/10 space-y-1.5"
                    >
                      <div className="flex items-center gap-2">
                        {entry.thumbnail ? (
                          <img src={entry.thumbnail} alt={entry.name} className="w-10 h-10 rounded-lg object-cover bg-slate-900 shrink-0" />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-slate-900 flex items-center justify-center shrink-0">
                            <User className="w-4 h-4 text-slate-400" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          {renameId === entry.id ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                className="w-full px-1.5 py-0.5 rounded bg-slate-900 border border-sky-400 text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  renameCharacterSlot(entry.id, renameDraft);
                                  setSavedList(listSavedCharacters());
                                  setRenameId(null);
                                }}
                                className="p-1 rounded bg-sky-500 text-slate-950 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <div className="text-xs font-semibold text-white truncate">{entry.name}</div>
                          )}
                          <div className="text-[10px] text-slate-400">
                            {entry.config.baseModel} · {entry.config.personality}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onChangeConfig(cloneCharacterConfig(entry.config));
                            flashStatus(`Memuat "${entry.name}"`);
                          }}
                          className="flex-1 py-1 rounded-md bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 text-[11px] font-semibold cursor-pointer"
                        >
                          Muat
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            duplicateCharacterSlot(entry.id);
                            setSavedList(listSavedCharacters());
                          }}
                          title="Duplikat"
                          className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenameId(entry.id);
                            setRenameDraft(entry.name);
                          }}
                          title="Ubah Nama"
                          className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            deleteCharacterSlot(entry.id);
                            setSavedList(listSavedCharacters());
                          }}
                          title="Hapus"
                          className="p-1.5 rounded-md bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* ASSET EDITOR LIST */}
        {bottomTab === 'asset_editor' && (
          <div className="space-y-1.5">
            {filteredLeftAssets.map((asset) => {
              const selected = selectedEditorAsset?.id === asset.id;
              return (
                <button
                  key={`${asset.category}_${asset.id}`}
                  type="button"
                  onClick={() => {
                    setSelectedEditorAssetId(asset.id);
                    handleEquipAsset(asset);
                  }}
                  className={`w-full p-2 rounded-xl border text-left flex items-center gap-2.5 cursor-pointer ${
                    selected
                      ? 'bg-sky-500/15 border-sky-400 text-white'
                      : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="w-14 shrink-0">
                    <AssetThumbnailSvg asset={asset} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate">{asset.name}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {asset.category} · {asset.slot} · {asset.isCustom ? 'Custom' : 'Built-in'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  const renderRightInspectorContent = () => (
    <div className="flex flex-col h-full">
      {/* Inspector Header */}
      <div className="p-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="text-xs font-bold font-display text-white truncate">
            {bottomTab === 'asset_editor' ? 'Editor Properti Asset' : 'Pengaturan Warna & Proporsi'}
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {bottomTab === 'asset_editor'
              ? selectedEditorAsset?.modelPath
              : `Slot aktif: ${
                  bottomTab === 'hair'
                    ? 'hair'
                    : bottomTab === 'clothing'
                      ? clothingSubTab
                      : bottomTab === 'accessories'
                        ? accessorySubTab
                        : bottomTab
                }`}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup Studio"
          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Inspector Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Character Name Field */}
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-300">Nama Karakter</label>
          <input
            type="text"
            value={config.name}
            onChange={(e) => onChangeConfig({ ...cloneCharacterConfig(config), name: e.target.value })}
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white focus:outline-none focus:border-sky-400"
          />
        </div>

        {bottomTab === 'asset_editor' && selectedEditorAsset ? (
          /* ---- ASSET EDITOR INSPECTOR ---- */
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-300">Nama Asset</label>
              <input
                type="text"
                value={selectedEditorAsset.name}
                onChange={(e) => updateSelectedEditorAsset({ name: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-300">Kategori</label>
                <select
                  value={selectedEditorAsset.category}
                  onChange={(e) => updateSelectedEditorAsset({ category: e.target.value as AssetCategory })}
                  className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-slate-200"
                >
                  <option value="base">base</option>
                  <option value="headwear">headwear</option>
                  <option value="hair">hair</option>
                  <option value="top">top</option>
                  <option value="bottom">bottom</option>
                  <option value="shoes">shoes</option>
                  <option value="accessories">accessories</option>
                  <option value="special">special</option>
                  <option value="signature">signature</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-300">Material</label>
                <select
                  value={selectedEditorAsset.material}
                  onChange={(e) => updateSelectedEditorAsset({ material: e.target.value as MaterialFinish })}
                  className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-slate-200"
                >
                  <option value="matte">Matte</option>
                  <option value="fabric">Fabric</option>
                  <option value="satin">Satin</option>
                  <option value="glossy">Glossy</option>
                  <option value="metallic">Metallic</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-300">Warna Default Asset</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={normalizeHex(selectedEditorAsset.defaultColor, '#38BDF8')}
                  onChange={(e) => updateSelectedEditorAsset({ defaultColor: e.target.value.toUpperCase() })}
                  className="w-9 h-8 rounded bg-transparent border border-white/15 cursor-pointer"
                />
                <span className="text-xs font-mono-num text-slate-300">{selectedEditorAsset.defaultColor}</span>
              </div>
            </div>

            {/* Position / Rotation / Scale for Asset */}
            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="text-[11px] font-semibold text-slate-300">Posisi, Rotasi & Skala Asset</div>
              {(['x', 'y', 'z'] as const).map((axis) => (
                <div key={`asset_off_${axis}`} className="flex items-center gap-2">
                  <span className="text-[11px] font-mono-num text-slate-400 w-10">Pos {axis.toUpperCase()}</span>
                  <input
                    type="range"
                    min={-0.3}
                    max={0.3}
                    step={0.01}
                    value={selectedEditorAsset.offset[axis]}
                    onChange={(e) =>
                      updateSelectedEditorAsset({
                        offset: { ...selectedEditorAsset.offset, [axis]: parseFloat(e.target.value) },
                      })
                    }
                    className="flex-1 accent-sky-400"
                  />
                  <span className="text-[10px] font-mono-num text-slate-300 w-9 text-right">
                    {selectedEditorAsset.offset[axis].toFixed(2)}
                  </span>
                </div>
              ))}
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono-num text-slate-400 w-10">Rot Y</span>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={5}
                  value={selectedEditorAsset.rotation.y}
                  onChange={(e) =>
                    updateSelectedEditorAsset({
                      rotation: { ...selectedEditorAsset.rotation, y: parseFloat(e.target.value) },
                    })
                  }
                  className="flex-1 accent-sky-400"
                />
                <span className="text-[10px] font-mono-num text-slate-300 w-9 text-right">
                  {Math.round(selectedEditorAsset.rotation.y)}°
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono-num text-slate-400 w-10">Skala</span>
                <input
                  type="range"
                  min={0.6}
                  max={1.5}
                  step={0.02}
                  value={selectedEditorAsset.scale}
                  onChange={(e) => updateSelectedEditorAsset({ scale: parseFloat(e.target.value) })}
                  className="flex-1 accent-amber-400"
                />
                <span className="text-[10px] font-mono-num text-slate-300 w-9 text-right">
                  {selectedEditorAsset.scale.toFixed(2)}x
                </span>
              </div>
            </div>

            {/* Asset Import / Thumbnail / Export Actions */}
            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <div className="text-[11px] font-semibold text-slate-300">Impor & Manajemen Asset</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => glbInputRef.current?.click()}
                  className="px-2 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-sky-400" />
                  <span>Impor GLB/glTF</span>
                </button>
                <button
                  type="button"
                  onClick={() => pngInputRef.current?.click()}
                  className="px-2 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Impor PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => assetJsonInputRef.current?.click()}
                  className="px-2 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-amber-400" />
                  <span>Impor JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const thumb = onCapturePreviewPNG(false);
                    if (thumb) {
                      updateSelectedEditorAsset({ customThumbnailDataUrl: thumb });
                      flashStatus('Thumbnail 3D diperbarui!');
                    }
                  }}
                  className="px-2 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 text-sky-400" />
                  <span>Buat Thumbnail</span>
                </button>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => exportAssetJSON(selectedEditorAsset)}
                  className="flex-1 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 text-[11px] font-semibold cursor-pointer"
                >
                  Ekspor Asset JSON
                </button>
                {selectedEditorAsset.isCustom && (
                  <button
                    type="button"
                    onClick={() => {
                      characterAssetLibrary.deleteCustomAsset(selectedEditorAsset.id);
                      setAssetVersionTick((t) => t + 1);
                      setSelectedEditorAssetId('top_hoodie');
                      flashStatus('Asset custom dihapus.');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-[11px] font-semibold cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* ---- COLOR, PATTERN & TRANSFORM INSPECTOR ---- */
          <>
            {/* Color Channel Switcher */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
                  <Palette className="w-3.5 h-3.5 text-sky-400" />
                  <span>Kustomisasi Warna</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const rnd = CURATED_COLOR_SWATCHES[Math.floor(Math.random() * CURATED_COLOR_SWATCHES.length)];
                    updateCurrentColor(rnd);
                  }}
                  className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 cursor-pointer"
                >
                  Acak Warna
                </button>
              </div>

              {bottomTab !== 'character' && (
                <div className={`grid gap-1 bg-slate-950 p-1 rounded-lg ${bottomTab === 'face' ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  {(bottomTab === 'hair'
                    ? ([
                        { id: 'primary', label: 'Utama' },
                        { id: 'secondary', label: 'Highlight' },
                      ] as { id: 'primary' | 'secondary' | 'accent' | 'patternColor'; label: string }[])
                    : bottomTab === 'face'
                      ? ([
                          { id: 'primary', label: 'Mata' },
                          { id: 'accent', label: 'Bibir' },
                          { id: 'secondary', label: 'Pipi' },
                        ] as { id: 'primary' | 'secondary' | 'accent' | 'patternColor'; label: string }[])
                      : ([
                          { id: 'primary', label: 'Utama' },
                          { id: 'secondary', label: 'Sekunder' },
                          { id: 'accent', label: 'Aksen' },
                          { id: 'patternColor', label: 'Pola' },
                        ] as { id: 'primary' | 'secondary' | 'accent' | 'patternColor'; label: string }[])
                  ).map((ch) => {
                    const isActive =
                      colorChannel === ch.id ||
                      (bottomTab === 'face' && colorChannel === 'patternColor' && ch.id === 'primary') ||
                      (bottomTab === 'hair' && (colorChannel === 'accent' || colorChannel === 'patternColor') && ch.id === 'primary');
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setColorChannel(ch.id)}
                        className={`py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                          isActive ? 'bg-sky-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {ch.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Color Picker + HEX Input */}
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={normalizeHex(currentColorValue, '#3B82F6')}
                  onChange={(e) => {
                    setHexDraft('');
                    updateCurrentColor(e.target.value);
                  }}
                  className="w-10 h-9 rounded-lg bg-transparent border border-white/15 cursor-pointer shrink-0"
                />
                <input
                  type="text"
                  value={hexDraft || currentColorValue}
                  onChange={(e) => {
                    const v = e.target.value;
                    setHexDraft(v);
                    if (/^#?[0-9a-fA-F]{6}$/.test(v.trim())) {
                      updateCurrentColor(v.trim());
                    }
                  }}
                  onBlur={() => setHexDraft('')}
                  placeholder="#EF4444"
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs font-mono-num text-white uppercase"
                />
              </div>

              {/* RGB Inputs */}
              <div className="grid grid-cols-3 gap-1.5">
                {(['r', 'g', 'b'] as const).map((ch) => (
                  <label key={ch} className="bg-slate-950 border border-white/10 rounded-lg px-2 py-1 flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">{ch}</span>
                    <input
                      type="number"
                      min={0}
                      max={255}
                      value={rgbVal[ch]}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        const nextRgb = { ...rgbVal, [ch]: Number.isNaN(val) ? 0 : val };
                        updateCurrentColor(rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b));
                      }}
                      className="w-10 bg-transparent text-right text-[11px] font-mono-num text-white focus:outline-none"
                    />
                  </label>
                ))}
              </div>

              {/* Preset Swatches */}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(bottomTab === 'character'
                  ? SKIN_COLOR_SWATCHES
                  : bottomTab === 'hair'
                    ? HAIR_COLOR_SWATCHES
                    : bottomTab === 'face' && colorChannel === 'accent'
                      ? ['#141824', '#1E293B', '#3F2318', '#7F1D1D', '#E25059', '#F43F5E', '#FB7185', '#EC4899']
                      : CURATED_COLOR_SWATCHES
                ).map((hex) => {
                  const active = currentColorValue.toUpperCase() === hex.toUpperCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateCurrentColor(hex)}
                      style={{ backgroundColor: hex }}
                      aria-label={hex}
                      className={`w-6 h-6 rounded-md border-2 cursor-pointer transition-transform ${
                        active ? 'border-amber-400 scale-110' : 'border-white/20 hover:scale-105'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Pattern & Material Finish Selector (for Clothing) */}
            {(bottomTab === 'clothing' || bottomTab === 'accessories') && (
              <div className="space-y-2 pt-3 border-t border-white/10">
                <div className="text-[11px] font-semibold text-slate-300">Pola Original & Material</div>
                {bottomTab === 'clothing' && clothingSubTab === 'top' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {PATTERN_OPTIONS.map((pat) => (
                      <button
                        key={pat.id}
                        type="button"
                        onClick={() => updateSlotPattern(pat.id)}
                        className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium text-left cursor-pointer ${
                          (config.colors.top.pattern || 'solid') === pat.id
                            ? 'bg-sky-500/20 border-sky-400 text-white'
                            : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {pat.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-5 gap-1">
                  {(['fabric', 'matte', 'satin', 'glossy', 'metallic'] as MaterialFinish[]).map((mat) => (
                    <button
                      key={mat}
                      type="button"
                      onClick={() => updateSlotMaterial(mat)}
                      className={`py-1 rounded-md border text-[10px] font-semibold capitalize cursor-pointer ${
                        (config.colors[activeColorSlotKey].material || 'fabric') === mat
                          ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                          : 'bg-slate-950/70 border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {mat}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Body Part Proportions (Gemuk / Kurus Sliders) */}
            {(bottomTab === 'character' ||
              bottomTab === 'face' ||
              bottomTab === 'hair' ||
              bottomTab === 'clothing' ||
              bottomTab === 'accessories') && (
              <div className="space-y-2 pt-3 border-t border-white/10">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
                    <Sliders className="w-3.5 h-3.5 text-sky-400" />
                    <span>Proporsi Tubuh</span>
                  </span>
                  <button
                    type="button"
                    onClick={resetBodyProportions}
                    className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
                  >
                    Reset
                  </button>
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-500 px-0.5">
                  <span>Kurus / Ramping</span>
                  <span>Gemuk / Tebal</span>
                </div>

                {(
                  [
                    { key: 'headWidth', label: 'Kepala', min: 0.78, max: 1.28, accent: 'accent-amber-400' },
                    { key: 'torsoWidth', label: 'Badan', min: 0.72, max: 1.4, accent: 'accent-sky-400' },
                    { key: 'armThickness', label: 'Lengan', min: 0.72, max: 1.4, accent: 'accent-sky-400' },
                    { key: 'thighThickness', label: 'Paha', min: 0.72, max: 1.4, accent: 'accent-sky-400' },
                    { key: 'calfThickness', label: 'Betis', min: 0.72, max: 1.45, accent: 'accent-sky-400' },
                  ] as const
                ).map((item) => {
                  const val = bodyProportions[item.key] ?? 1;
                  return (
                    <div key={item.key} className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-400 w-12 shrink-0">{item.label}</span>
                      <input
                        type="range"
                        min={item.min}
                        max={item.max}
                        step={0.02}
                        value={val}
                        onChange={(e) => updateBodyProportion(item.key, parseFloat(e.target.value))}
                        className={`flex-1 ${item.accent}`}
                      />
                      <span className="text-[10px] font-mono-num text-slate-300 w-10 text-right shrink-0">
                        {val.toFixed(2)}x
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Export & Import Actions */}
        <div className="space-y-1.5 pt-3 border-t border-white/10">
          <div className="text-[11px] font-semibold text-slate-300">Simpan, Impor & Ekspor</div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleSaveCurrentCharacter}
              className="px-2.5 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Simpan Slot</span>
            </button>
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Impor JSON</span>
            </button>
            <button
              type="button"
              onClick={() => {
                exportCharacterJSON(config);
                flashStatus('Konfigurasi JSON karakter diunduh!');
              }}
              className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>Ekspor JSON</span>
            </button>
            <button
              type="button"
              onClick={handleExportGLBClick}
              className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              <span>Ekspor GLB</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              onCapturePreviewPNG(true);
              flashStatus('Preview PNG karakter disimpan!');
            }}
            className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-emerald-400" />
            <span>Ekspor Preview PNG</span>
          </button>
        </div>
      </div>

      {/* Primary Apply & Close CTA */}
      <div className="p-3 border-t border-white/10 bg-slate-950 shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer transition-colors"
        >
          Pakai Karakter & Main
        </button>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col">
      {/* Hidden File Inputs */}
      <input ref={jsonInputRef} type="file" accept=".json,application/json" onChange={handleImportCharacterJSON} className="hidden" />
      <input ref={glbInputRef} type="file" accept=".glb,.gltf" onChange={handleImportGLBAsset} className="hidden" />
      <input ref={pngInputRef} type="file" accept=".png,image/png" onChange={handleImportPngTexture} className="hidden" />
      <input ref={assetJsonInputRef} type="file" accept=".json,application/json" onChange={handleImportAssetJSON} className="hidden" />

      {/* Main 3-Column Area (Left Library | Center 3D Viewport | Right Inspector) */}
      <div className="flex-1 min-h-0 flex relative">
        {/* LEFT PANEL (Desktop & Tablet) */}
        <aside className="hidden md:flex pointer-events-auto w-[276px] lg:w-[296px] h-full bg-[#0c1220]/96 border-r border-white/10 flex-col shrink-0">
          {renderLeftPanelContent()}
        </aside>

        {/* CENTER 3D VIEWPORT OVERLAY (100% Unobstructed Center) */}
        <main className="flex-1 min-w-0 flex flex-col justify-between p-2.5 md:p-3 pointer-events-none relative">
          {/* Top Camera & Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="pointer-events-auto flex flex-wrap items-center gap-1 bg-[#0c1220]/92 border border-white/15 rounded-xl p-1 shadow-lg">
              {(
                [
                  { id: 'front', label: 'Depan' },
                  { id: 'side', label: 'Samping' },
                  { id: 'back', label: 'Belakang' },
                ] as { id: StudioCameraPreset; label: string }[]
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSetCameraPreset(v.id)}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  {v.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onSetCameraPreset('reset')}
                title="Reset Kamera"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <div className="w-px h-4 bg-white/15 mx-0.5" />
              <button
                type="button"
                onClick={() => {
                  const next = controlMode === 'rotate' ? 'pan' : 'rotate';
                  setControlMode(next);
                  onSetControlMode(next);
                }}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  controlMode === 'pan' ? 'bg-sky-500 text-slate-950 font-bold' : 'bg-slate-800 text-slate-200'
                }`}
              >
                {controlMode === 'rotate' ? <RotateCw className="w-3.5 h-3.5" /> : <Move className="w-3.5 h-3.5" />}
                <span>{controlMode === 'rotate' ? 'Putar' : 'Geser'}</span>
              </button>
              <button
                type="button"
                onClick={() => onZoom(0.8)}
                aria-label="Zoom In"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onZoom(1.22)}
                aria-label="Zoom Out"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Background Selector + Random + Reset */}
            <div className="pointer-events-auto flex items-center gap-1 bg-[#0c1220]/92 border border-white/15 rounded-xl p-1 shadow-lg">
              {(
                [
                  { id: 'slate', color: '#1E293B', label: 'Studio' },
                  { id: 'sky', color: '#7DD3FC', label: 'Langit' },
                  { id: 'cream', color: '#FDE68A', label: 'Hangat' },
                  { id: 'midnight', color: '#090D16', label: 'Malam' },
                ] as { id: StudioBackgroundPreset; color: string; label: string }[]
              ).map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  onClick={() => handleSetBg(bg.id)}
                  title={`Latar ${bg.label}`}
                  style={{ backgroundColor: bg.color }}
                  className={`w-5 h-5 rounded-md border-2 cursor-pointer ${
                    bgPreset === bg.id ? 'border-amber-400 scale-110' : 'border-white/25'
                  }`}
                />
              ))}
              <div className="w-px h-4 bg-white/15 mx-0.5" />
              <button
                type="button"
                onClick={onRandomize}
                className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Acak</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetAppearance();
                  flashStatus('Tampilan dikembalikan ke default.');
                }}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Reset
              </button>
            </div>
          </div>

          {/* Mobile Drawer Triggers */}
          <div className="flex md:hidden items-center justify-between gap-2 my-auto pointer-events-none">
            <button
              type="button"
              onClick={() => setMobilePanel(mobilePanel === 'left' ? 'none' : 'left')}
              className="pointer-events-auto px-3 py-2 rounded-xl bg-[#0c1220]/95 border border-white/15 text-xs font-bold text-white shadow-lg"
            >
              Asset
            </button>
            <button
              type="button"
              onClick={() => setMobilePanel(mobilePanel === 'right' ? 'none' : 'right')}
              className="pointer-events-auto px-3 py-2 rounded-xl bg-[#0c1220]/95 border border-white/15 text-xs font-bold text-white shadow-lg"
            >
              Warna & Simpan
            </button>
          </div>

          {/* Status Toast + Quiet Viewport Hint */}
          <div className="flex flex-col items-center gap-1.5">
            {statusMessage && (
              <div className="pointer-events-auto px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold shadow-lg">
                {statusMessage}
              </div>
            )}
            <div className="hidden md:flex items-center gap-2 px-3 py-1 rounded-lg bg-[#0c1220]/82 border border-white/10 text-[11px] text-slate-300">
              <span>Seret: Putar 360°</span>
              <span aria-hidden="true">·</span>
              <span>Scroll: Zoom</span>
              <span aria-hidden="true">·</span>
              <span>Diam 5 dtk: Pose Otomatis ({IDLE_POSE_LABELS[activeIdlePose as keyof typeof IDLE_POSE_LABELS] || 'Aktif'})</span>
            </div>
          </div>
        </main>

        {/* RIGHT INSPECTOR PANEL (Desktop & Tablet) */}
        <aside className="hidden md:flex pointer-events-auto w-[276px] lg:w-[296px] h-full bg-[#0c1220]/96 border-l border-white/10 flex-col shrink-0">
          {renderRightInspectorContent()}
        </aside>

        {/* Mobile Overlay Drawer */}
        {mobilePanel !== 'none' && (
          <div className="md:hidden pointer-events-auto fixed inset-x-0 bottom-14 top-16 z-40 bg-[#0c1220]/98 border-t border-white/15 flex flex-col">
            <div className="px-3 py-2 border-b border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => setMobilePanel('none')}
                className="px-2.5 py-1 rounded-lg bg-slate-800 text-xs font-semibold text-white"
              >
                Tutup Panel
              </button>
            </div>
            <div className="flex-1 min-h-0">
              {mobilePanel === 'left' ? renderLeftPanelContent() : renderRightInspectorContent()}
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM NAVIGATION TAB BAR */}
      <footer className="pointer-events-auto h-13 bg-[#090d16]/98 border-t border-white/12 px-3 flex items-center justify-center gap-1.5 overflow-x-auto shrink-0">
        {BOTTOM_TABS.map((t) => {
          const active = bottomTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setBottomTab(t.id);
                if (t.id === 'face' || t.id === 'hair') onSetCameraPreset('front');
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'bg-sky-500 text-slate-950 font-bold'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </footer>
    </div>
  );
}
