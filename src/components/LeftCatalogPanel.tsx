import React, { useMemo, useState } from 'react';
import { Search, Sparkles, Check } from 'lucide-react';
import { getAssetThumbnailSvg } from '@/src/assets/characters/thumbnails';
import {
  EMOTION_PRESETS,
  EYE_DEFAULT_COLORS,
  EYE_OPTIONS,
  EYEBROW_OPTIONS,
  MOUTH_OPTIONS,
  NOSE_OPTIONS,
} from '@/src/assets/characters/catalog';
import { renderEyePreview } from '@/src/assets/characters/eyePreviews';
import { renderEyebrowPreview } from '@/src/assets/characters/browPreviews';
import { renderNosePreview } from '@/src/assets/characters/nosePreviews';
import { renderMouthPreview } from '@/src/assets/characters/mouthPreviews';
import {
  AssetCategory,
  BodyProportionsConfig,
  CharacterConfig,
  ColorConfig,
  CustomHairGlbConfig,
  CustomHeadGlbConfig,
  EmotionId,
  EyeStyle,
  EyebrowStyle,
  ModularAsset,
  MouthStyle,
  NoseStyle,
  Rarity,
  TransformConfig,
} from '@/src/types/character';
import { HeadModelSelector } from '@/src/components/HeadModelSelector';
import { HairGlbPanel } from '@/src/components/HairGlbPanel';

export type CatalogTab =
  | AssetCategory
  | 'face'
  | 'presets';

interface LeftCatalogPanelProps {
  activeTab: CatalogTab;
  onTabChange: (tab: CatalogTab) => void;
  catalog: ModularAsset[];
  config: CharacterConfig;
  selectedSlotForInspect: string;
  onSelectSlotForInspect: (slotKey: string) => void;
  onSelectBase: (baseId: string) => void;
  onSelectClothing: (slot: 'headwear' | 'top' | 'bottom' | 'shoes', assetId: string) => void;
  onSelectHair: (assetId: string) => void;
  onToggleAccessory: (assetId: string) => void;
  onToggleSpecial: (assetId: string) => void;
  onSelectSignature: (assetId: string) => void;
  onSetEmotion: (emotionId: EmotionId) => void;
  onUpdateFacePart: (patch: Partial<CharacterConfig['face']>) => void;
  onUpdateHeadModel?: (
    headModel: 'default' | 'anime' | 'custom_glb',
    customHead?: CustomHeadGlbConfig,
  ) => void;
  onUpdateCustomHead?: (patch: Partial<CustomHeadGlbConfig>) => void;
  onUpdateProportions?: (patch: Partial<BodyProportionsConfig>) => void;
  onEquipCustomHairGlb?: (
    customGlb: CustomHairGlbConfig,
    colors?: Partial<ColorConfig>,
    transform?: TransformConfig,
  ) => void;
  onUpdateCustomHairGlb?: (patch: Partial<CustomHairGlbConfig>) => void;
  onUpdateHairColors?: (colors: ColorConfig) => void;
  onUpdateHairTransform?: (transform: TransformConfig) => void;
  presets: CharacterConfig[];
  onLoadPreset: (preset: CharacterConfig) => void;
}

const CATEGORIES: { id: CatalogTab; label: string }[] = [
  { id: 'base', label: 'Character' },
  { id: 'face', label: 'Face & Mood' },
  { id: 'hair', label: 'Hair' },
  { id: 'headwear', label: 'Topi / Hat' },
  { id: 'top', label: 'Tops' },
  { id: 'bottom', label: 'Bottoms' },
  { id: 'footwear', label: 'Footwear' },
  { id: 'accessories', label: 'Accessories' },
  { id: 'companions', label: 'Special' },
  { id: 'signature', label: 'Signature' },
  { id: 'presets', label: 'Presets' },
];



export const LeftCatalogPanel: React.FC<LeftCatalogPanelProps> = ({
  activeTab,
  onTabChange,
  catalog,
  config,
  onSelectSlotForInspect,
  onSelectBase,
  onSelectClothing,
  onSelectHair,
  onToggleAccessory,
  onToggleSpecial,
  onSelectSignature,
  onSetEmotion,
  onUpdateFacePart,
  onUpdateHeadModel,
  onUpdateCustomHead,
  onUpdateProportions,
  onEquipCustomHairGlb,
  onUpdateCustomHairGlb,
  onUpdateHairColors,
  onUpdateHairTransform,
  presets,
  onLoadPreset,
}) => {
  const [search, setSearch] = useState('');
  const [rarityFilter, setRarityFilter] = useState<Rarity | 'All'>('All');
  const [accFilter, setAccFilter] = useState<'all' | 'glasses' | 'other'>('all');

  const filteredAssets = useMemo(() => {
    const list = catalog.filter((a) => {
      if (a.category !== activeTab) return false;
      if (activeTab === 'accessories') {
        if (accFilter === 'glasses' && a.slot !== 'head_face') return false;
        if (accFilter === 'other' && a.slot === 'head_face') return false;
      }
      if (rarityFilter !== 'All' && a.rarity !== rarityFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return a.name.toLowerCase().includes(q) || a.description.toLowerCase().includes(q);
      }
      return true;
    });
    if (activeTab === 'hair') {
      return [...list].sort((a, b) => (a.id === 'hair_none' ? -1 : b.id === 'hair_none' ? 1 : 0));
    }
    return list;
  }, [catalog, activeTab, accFilter, rarityFilter, search]);

  const isEquipped = (asset: ModularAsset): boolean => {
    switch (asset.category) {
      case 'base':
        return config.baseModel === asset.id;
      case 'hair':
        return config.hair.assetId === asset.id;
      case 'headwear':
        return config.clothing.headwear.assetId === asset.id;
      case 'top':
        return config.clothing.top.assetId === asset.id;
      case 'bottom':
        return config.clothing.bottom.assetId === asset.id;
      case 'footwear':
        return config.clothing.shoes.assetId === asset.id;
      case 'accessories':
        return config.accessories.includes(asset.id);
      case 'companions':
        return config.specialItems.includes(asset.id);
      case 'signature':
        return config.signature.assetId === asset.id;
      default:
        return false;
    }
  };

  const handleAssetClick = (asset: ModularAsset) => {
    switch (asset.category) {
      case 'base':
        onSelectBase(asset.id);
        onSelectSlotForInspect('base');
        break;
      case 'hair':
        onSelectHair(asset.id);
        onSelectSlotForInspect('hair');
        break;
      case 'headwear':
        onSelectClothing('headwear', asset.id);
        onSelectSlotForInspect('headwear');
        break;
      case 'top':
        onSelectClothing('top', asset.id);
        onSelectSlotForInspect('top');
        break;
      case 'bottom':
        onSelectClothing('bottom', asset.id);
        onSelectSlotForInspect('bottom');
        break;
      case 'footwear':
        onSelectClothing('shoes', asset.id);
        onSelectSlotForInspect('shoes');
        break;
      case 'accessories':
        onToggleAccessory(asset.id);
        onSelectSlotForInspect(`acc:${asset.id}`);
        break;
      case 'companions':
        onToggleSpecial(asset.id);
        onSelectSlotForInspect(`sp:${asset.id}`);
        break;
      case 'signature':
        onSelectSignature(asset.id);
        onSelectSlotForInspect('signature');
        break;
    }
  };

  return (
    <aside className="w-[min(19rem,85vw)] max-w-full shrink-0 bg-white border-r border-slate-200 flex flex-col h-full min-h-0 overflow-hidden">
      {/* Category selector */}
      <div className="p-3 border-b border-slate-200">
        <div className="flex flex-wrap gap-1">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              onClick={() => onTabChange(c.id)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === c.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Search & Filter (shown for asset categories) */}
      {activeTab !== 'face' && activeTab !== 'presets' && (
        <div className="p-3 border-b border-slate-100 space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${activeTab} assets...`}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>{filteredAssets.length} items</span>
            <select
              value={rarityFilter}
              onChange={(e) => setRarityFilter(e.target.value as Rarity | 'All')}
              className="bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-slate-700 focus:outline-none"
            >
              <option value="All">All Rarities</option>
              <option value="Common">Common</option>
              <option value="Uncommon">Uncommon</option>
              <option value="Rare">Rare</option>
              <option value="Epic">Epic</option>
              <option value="Legendary">Legendary</option>
            </select>
          </div>
          {activeTab === 'headwear' && (
            <button
              onClick={() => {
                onSelectClothing('headwear', 'hat_none');
                onSelectSlotForInspect('headwear');
              }}
              className={`w-full px-3 py-2 rounded-lg border text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                config.clothing.headwear.assetId === 'hat_none'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
              }`}
            >
              <span>Tanpa Topi (No Hat)</span>
              <span className="text-[11px] opacity-85">
                {config.clothing.headwear.assetId === 'hat_none' ? 'Aktif' : 'Lepas Topi'}
              </span>
            </button>
          )}
          {activeTab === 'hair' && (
            <button
              onClick={() => {
                onSelectHair('hair_none');
                onSelectSlotForInspect('hair');
              }}
              className={`w-full px-3 py-2 rounded-lg border text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                config.hair.assetId === 'hair_none'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
              }`}
            >
              <span>Tanpa Rambut</span>
              <span className="text-[11px] opacity-85">
                {config.hair.assetId === 'hair_none' ? 'Aktif' : 'Lepas Rambut'}
              </span>
            </button>
          )}
          {activeTab === 'accessories' && (
            <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-lg">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'glasses', label: 'Kacamata' },
                  { id: 'other', label: 'Lainnya' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setAccFilter(tab.id)}
                  className={`py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                    accFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Scroll Area */}
      <div className="flex-1 overflow-y-auto studio-scroll p-3">
        {activeTab === 'face' ? (
          <div className="space-y-4">
            {onUpdateHeadModel && (
              <HeadModelSelector
                headModel={config.headModel}
                baseModel={config.baseModel}
                customHead={config.customHead}
                proportions={config.proportions}
                onUpdateHeadModel={onUpdateHeadModel}
                onUpdateCustomHead={onUpdateCustomHead}
                onUpdateProportions={onUpdateProportions}
              />
            )}

            {/* Emotion Presets */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold text-slate-900">Emotion Presets ({EMOTION_PRESETS.length})</h3>
                <span className="text-[11px] text-slate-500 capitalize">{config.face.emotion.replace('_', ' ')}</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {EMOTION_PRESETS.map((em) => {
                  const active = config.face.emotion === em.id;
                  return (
                    <button
                      key={em.id}
                      onClick={() => onSetEmotion(em.id)}
                      className={`px-2.5 py-2 text-xs text-left rounded-lg border transition-colors cursor-pointer whitespace-nowrap truncate ${
                        active
                          ? 'bg-blue-50 border-blue-500 text-blue-800 font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {em.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Individual Eyes */}
            <div>
              <h3 className="text-xs font-semibold text-slate-900 mb-2">Eye Shape ({EYE_OPTIONS.length})</h3>
              <div className="grid grid-cols-2 gap-1.5 max-h-72 overflow-y-auto pr-1">
                {EYE_OPTIONS.map((eye) => (
                  <button
                    key={eye.id}
                    onClick={() => {
                      const prevDefault = EYE_DEFAULT_COLORS[config.face.eyes];
                      const curCol = (config.face.eyeColor || '').toUpperCase();
                      const isAutoColor =
                        curCol === '#36231B' ||
                        curCol === '#1E293B' ||
                        curCol === '#5B3A29' ||
                        curCol === '#4338CA' ||
                        (prevDefault !== undefined && curCol === prevDefault.toUpperCase());
                      const nextDefault = EYE_DEFAULT_COLORS[eye.id];
                      if (isAutoColor) {
                        onUpdateFacePart({
                          eyes: eye.id as EyeStyle,
                          eyeColor: nextDefault ?? '#36231B',
                        });
                      } else {
                        onUpdateFacePart({ eyes: eye.id as EyeStyle });
                      }
                    }}
                    title={eye.label}
                    className={`px-2 py-1.5 text-xs text-left rounded-lg border transition-colors cursor-pointer flex items-center gap-1.5 min-w-0 ${
                      config.face.eyes === eye.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="w-7 h-5 rounded bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
                      <svg viewBox="0 0 32 24" className="w-6 h-4.5">
                        {renderEyePreview(eye.id)}
                      </svg>
                    </span>
                    <span className="truncate">{eye.label}</span>
                  </button>
                ))}
              </div>
              <div className="mt-2.5 space-y-2">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>Ukuran Mata</span>
                    <span>{(config.face.eyeSize ?? 1).toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.65}
                    max={1.4}
                    step={0.02}
                    value={config.face.eyeSize ?? 1}
                    onChange={(e) => onUpdateFacePart({ eyeSize: parseFloat(e.target.value) })}
                    className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>Posisi Mata (+ Alis)</span>
                    <span>
                      {(config.face.eyeOffsetY ?? 0) > 0
                        ? `+${config.face.eyeOffsetY}`
                        : (config.face.eyeOffsetY ?? 0)}{' '}
                      px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-28}
                    max={36}
                    step={1}
                    value={config.face.eyeOffsetY ?? 0}
                    onChange={(e) => onUpdateFacePart({ eyeOffsetY: parseInt(e.target.value, 10) })}
                    className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Eyebrows */}
            <div>
              <h3 className="text-xs font-semibold text-slate-900 mb-2">
                Eyebrows ({EYEBROW_OPTIONS.length})
              </h3>
              <div className="grid grid-cols-2 gap-1.5 max-h-72 overflow-y-auto pr-1">
                {EYEBROW_OPTIONS.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => onUpdateFacePart({ eyebrows: b.id as EyebrowStyle })}
                    title={b.label}
                    className={`px-2 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer flex items-center gap-1.5 min-w-0 ${
                      config.face.eyebrows === b.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <svg
                      viewBox="0 0 32 18"
                      className="w-8 h-5 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      {renderEyebrowPreview(b.id)}
                    </svg>
                    <span className="truncate">{b.label}</span>
                  </button>
                ))}
              </div>
              <div className="mt-2.5 space-y-2">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>Tebal Alis</span>
                    <span>{(config.face.eyebrowThickness ?? 1).toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.35}
                    max={2.0}
                    step={0.05}
                    value={config.face.eyebrowThickness ?? 1}
                    onChange={(e) => onUpdateFacePart({ eyebrowThickness: parseFloat(e.target.value) })}
                    className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>Panjang Alis</span>
                    <span>{(config.face.eyebrowLength ?? 1).toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={1.65}
                    step={0.05}
                    value={config.face.eyebrowLength ?? 1}
                    onChange={(e) => onUpdateFacePart({ eyebrowLength: parseFloat(e.target.value) })}
                    className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Nose Shapes (including No Nose) */}
            <div>
              <h3 className="text-xs font-semibold text-slate-900 mb-2">
                Nose Line ({NOSE_OPTIONS.length})
              </h3>
              <div className="grid grid-cols-2 gap-1.5 max-h-72 overflow-y-auto pr-1">
                {NOSE_OPTIONS.map((n) => {
                  const currentNose = config.face.nose || 'none';
                  return (
                    <button
                      key={n.id}
                      onClick={() => onUpdateFacePart({ nose: n.id as NoseStyle })}
                      title={n.label}
                      className={`px-2 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer flex items-center gap-1.5 min-w-0 ${
                        currentNose === n.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="w-7 h-5 rounded bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0 text-slate-800">
                        <svg
                          viewBox="0 0 24 24"
                          className="w-5 h-5"
                          fill="none"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          {renderNosePreview(n.id)}
                        </svg>
                      </span>
                      <span className="truncate">{n.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-2.5 space-y-1">
                <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                  <span>Ukuran Hidung</span>
                  <span>{(config.face.noseSize ?? 1).toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.6}
                  step={0.05}
                  value={config.face.noseSize ?? 1}
                  onChange={(e) => onUpdateFacePart({ noseSize: parseFloat(e.target.value) })}
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
              </div>
            </div>

            {/* Mouths */}
            <div>
              <div className="flex items-center justify-between mb-2 gap-2">
                <h3 className="text-xs font-semibold text-slate-900">Mouth Shape ({MOUTH_OPTIONS.length})</h3>
                <span className="text-[10px] text-slate-400 truncate">Custom aktif di Normal</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 max-h-72 overflow-y-auto pr-1">
                {MOUTH_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    onClick={() =>
                      m.id === 'mouth_default'
                        ? onUpdateFacePart({ mouth: 'mouth_default' })
                        : onUpdateFacePart({ mouth: m.id as MouthStyle, emotion: 'normal' })
                    }
                    title={m.label}
                    className={`px-2 py-1.5 text-xs text-left rounded-lg border transition-colors cursor-pointer flex items-center gap-1.5 min-w-0 ${
                      config.face.mouth === m.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="w-8 h-5 rounded bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0 text-slate-800">
                      <svg
                        viewBox="0 0 32 22"
                        className="w-7 h-4.5"
                        fill="none"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        {renderMouthPreview(m.id)}
                      </svg>
                    </span>
                    <span className="truncate">{m.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : activeTab === 'presets' ? (
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900">Starter Costumes & Characters</h3>
            {presets.map((p) => (
              <button
                key={p.characterId}
                onClick={() => onLoadPreset(p)}
                className="w-full p-3 rounded-xl border border-slate-200 hover:border-blue-400 bg-white hover:bg-blue-50/40 text-left transition-colors cursor-pointer flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">{p.name}</div>
                  <div className="text-xs text-slate-500 capitalize">
                    {p.personality} · {p.clothing.top.assetId.replace('top_', '')}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span
                    className="w-4 h-4 rounded border border-slate-200"
                    style={{ backgroundColor: p.clothing.top.colors.primary }}
                  />
                  <span
                    className="w-4 h-4 rounded border border-slate-200"
                    style={{ backgroundColor: p.clothing.bottom.colors.primary }}
                  />
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {activeTab === 'hair' &&
              onEquipCustomHairGlb &&
              onUpdateCustomHairGlb &&
              onUpdateHairColors &&
              onUpdateHairTransform && (
                <HairGlbPanel
                  hair={config.hair}
                  onSelectBuiltinHair={onSelectHair}
                  onEquipCustomHairGlb={onEquipCustomHairGlb}
                  onUpdateCustomHairGlb={onUpdateCustomHairGlb}
                  onUpdateHairColors={onUpdateHairColors}
                  onUpdateHairTransform={onUpdateHairTransform}
                  onSelectHairSlotForInspect={() => onSelectSlotForInspect('hair')}
                />
              )}
            <div className="grid grid-cols-2 gap-2">
              {filteredAssets.map((asset) => {
              const equipped = isEquipped(asset);
              const svgMarkup = getAssetThumbnailSvg(asset);
              return (
                <button
                  key={asset.id}
                  onClick={() => handleAssetClick(asset)}
                  className={`group relative p-2.5 rounded-xl border text-left transition-colors cursor-pointer flex flex-col gap-1.5 ${
                    equipped
                      ? 'bg-blue-50/70 border-blue-500'
                      : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="relative w-full aspect-square rounded-lg bg-slate-100/80 flex items-center justify-center overflow-hidden p-2">
                    {asset.customThumbnailDataUrl ? (
                      <img
                        src={asset.customThumbnailDataUrl}
                        alt={asset.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <div
                        className="w-full h-full"
                        dangerouslySetInnerHTML={{ __html: svgMarkup }}
                      />
                    )}
                    {equipped && (
                      <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{asset.name}</div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1 truncate">
                      <span>{asset.rarity}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{asset.polyEstimate} tris</span>
                    </div>
                  </div>
                </button>
              );
            })}
            {filteredAssets.length === 0 && (
              <div className="col-span-2 py-8 text-center text-xs text-slate-500">
                <Sparkles className="w-5 h-5 mx-auto mb-1.5 text-slate-400" />
                No assets match your search.
              </div>
            )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
