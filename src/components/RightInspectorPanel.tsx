import React, { useMemo, useState } from 'react';
import { Dices, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import {
  COLOR_PALETTES,
  DEFAULT_BODY_PROPORTIONS,
  DEFAULT_SHIRT_DECALS,
  DEFAULT_SHIRT_DECAL_SIDE,
  DEFAULT_TRANSFORM,
  MOOD_LIST,
  PERSONALITY_LIST,
} from '@/src/assets/characters/catalog';
import {
  BodyProportionsConfig,
  CharacterConfig,
  ColorConfig,
  CustomHairGlbConfig,
  CustomHeadGlbConfig,
  HairFinishType,
  ModularAsset,
  MoodId,
  PatternType,
  PersonalityId,
  ShirtDecalSideConfig,
  ShirtDecalsConfig,
  ShirtFontStyle,
  TransformConfig,
} from '@/src/types/character';
import { HeadModelSelector } from '@/src/components/HeadModelSelector';
import { HAIR_COLOR_MODES, HAIR_FINISH_MODES } from '@/src/components/HairGlbPanel';

interface RightInspectorPanelProps {
  config: CharacterConfig;
  catalog: ModularAsset[];
  selectedSlot: string;
  onSelectSlot: (slot: string) => void;
  onUpdateSlotColors: (slot: string, colors: ColorConfig) => void;
  onUpdateSlotTransform: (slot: string, transform: TransformConfig) => void;
  onUpdateHairStyle?: (patch: { finish?: HairFinishType; customGlb?: CustomHairGlbConfig }) => void;
  onUpdateProportions: (patch: Partial<BodyProportionsConfig>) => void;
  onResetProportions: () => void;
  onUpdateSkinColor: (hex: string) => void;
  onUpdateHeadModel?: (
    headModel: 'default' | 'anime' | 'custom_glb',
    customHead?: CustomHeadGlbConfig,
  ) => void;
  onUpdateCustomHead?: (patch: Partial<CustomHeadGlbConfig>) => void;
  onUpdateFaceConfig: (patch: Partial<CharacterConfig['face']>) => void;
  onUpdateShirtDecals?: (decals: ShirtDecalsConfig) => void;
  onSelectPlainTee?: () => void;
  onUpdatePersonality: (p: PersonalityId) => void;
  onUpdateMood: (m: MoodId) => void;
  onQuickSave: () => void;
  onRemoveHat?: () => void;
  onOpenHatCatalog?: () => void;
}

const BLOCK_HEAD_CHAMFER_KEYS = new Set<keyof BodyProportionsConfig>([
  'cheekChamfer',
  'cheekChamferHeight',
  'headBackBottomChamfer',
  'faceSideChamferX',
  'faceSideChamferZ',
]);

const HEAD_SHAPE_ONLY_KEYS = new Set<keyof BodyProportionsConfig>([
  'headWidth',
  'headHeight',
  'headDepth',
  'cheekChamfer',
  'cheekChamferHeight',
  'headBackBottomChamfer',
  'faceSideChamferX',
  'faceSideChamferZ',
]);

const PROPORTION_SLIDER_DEFS: readonly {
  key: keyof BodyProportionsConfig;
  label: string;
  minLabel: string;
  maxLabel: string;
  min: number;
  max: number;
}[] = [
  { key: 'head', label: 'Kepala', minLabel: 'Kecil', maxLabel: 'Besar', min: 0.75, max: 1.3 },
  { key: 'bodyHeight', label: 'Tinggi Badan', minLabel: 'Pendek', maxLabel: 'Tinggi', min: 0.65, max: 1.45 },
  { key: 'headWidth', label: 'Lebar Kepala', minLabel: 'Ramping', maxLabel: 'Lebar', min: 0.50, max: 1.55 },
  { key: 'headHeight', label: 'Tinggi Kepala', minLabel: 'Pendek', maxLabel: 'Tinggi', min: 0.55, max: 1.55 },
  { key: 'headDepth', label: 'Lebar Samping Kepala', minLabel: 'Tipis', maxLabel: 'Tebal', min: 0.45, max: 1.45 },
  { key: 'cheekChamfer', label: 'Radius Bawah Kepala (Lebar)', minLabel: 'Kotak', maxLabel: 'Bulat', min: 0, max: 4.0 },
  { key: 'cheekChamferHeight', label: 'Radius Bawah Kepala (Tinggi)', minLabel: 'Kotak', maxLabel: 'Bulat', min: 0, max: 4.0 },
  { key: 'headBackBottomChamfer', label: 'Chamfer Bawah Belakang Kepala', minLabel: 'Kotak', maxLabel: 'Bulat', min: 0, max: 4.0 },
  { key: 'faceSideChamferX', label: 'Radius Vertikal Kepala (Lebar)', minLabel: 'Kotak', maxLabel: 'Bulat', min: 0, max: 4.0 },
  { key: 'faceSideChamferZ', label: 'Radius Vertikal Kepala (Tebal)', minLabel: 'Kotak', maxLabel: 'Bulat', min: 0, max: 4.0 },
  { key: 'neckHeight', label: 'Tinggi Leher', minLabel: 'Pendek', maxLabel: 'Tinggi', min: 0.4, max: 2.0 },
  { key: 'neckSize', label: 'Ukuran Leher', minLabel: 'Kecil', maxLabel: 'Besar', min: 0.55, max: 1.75 },
  { key: 'torsoWidth', label: 'Badan (Lebar)', minLabel: 'Kurus', maxLabel: 'Gemuk', min: 0.7, max: 1.4 },
  { key: 'torsoDepth', label: 'Badan (Tebal / Perut)', minLabel: 'Tipis', maxLabel: 'Berisi', min: 0.7, max: 1.4 },
  { key: 'torsoChamferLeftX', label: 'Chamfer Kiri (Panjang Lebar)', minLabel: 'Kotak', maxLabel: 'Dalam', min: 0, max: 4.0 },
  { key: 'torsoChamferLeftZ', label: 'Chamfer Kiri (Panjang Tebal)', minLabel: 'Kotak', maxLabel: 'Dalam', min: 0, max: 4.0 },
  { key: 'torsoChamferRightX', label: 'Chamfer Kanan (Panjang Lebar)', minLabel: 'Kotak', maxLabel: 'Dalam', min: 0, max: 4.0 },
  { key: 'torsoChamferRightZ', label: 'Chamfer Kanan (Panjang Tebal)', minLabel: 'Kotak', maxLabel: 'Dalam', min: 0, max: 4.0 },
  { key: 'torsoChamferTopY', label: 'Chamfer Atas Depan (Panjang Turun)', minLabel: 'Kotak', maxLabel: 'Dalam', min: 0, max: 4.0 },
  { key: 'torsoChamferTopZ', label: 'Chamfer Atas Depan (Panjang Tebal)', minLabel: 'Kotak', maxLabel: 'Dalam', min: 0, max: 4.0 },
  { key: 'torsoChamferBackTopY', label: 'Chamfer Atas Belakang (Panjang Turun)', minLabel: 'Kotak', maxLabel: 'Dalam', min: 0, max: 4.0 },
  { key: 'torsoChamferBackTopZ', label: 'Chamfer Atas Belakang (Panjang Tebal)', minLabel: 'Kotak', maxLabel: 'Dalam', min: 0, max: 4.0 },
  { key: 'arms', label: 'Lengan', minLabel: 'Kurus', maxLabel: 'Gemuk', min: 0.5, max: 1.4 },
  { key: 'legs', label: 'Paha', minLabel: 'Kurus', maxLabel: 'Gemuk', min: 0.55, max: 1.5 },
  { key: 'calves', label: 'Betis', minLabel: 'Kurus', maxLabel: 'Gemuk', min: 0.55, max: 1.5 },
];

const PATTERNS: { id: PatternType; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'gradient', label: 'Gradient' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'polkadot', label: 'Polkadot' },
  { id: 'abstract', label: 'Abstract' },
  { id: 'adventure', label: 'Adventure' },
];

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return { r: 255, g: 255, b: 255 };
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return { r: 255, g: 255, b: 255 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function randomHex(): string {
  const pal = COLOR_PALETTES.studio;
  if (Math.random() < 0.5) return pal[Math.floor(Math.random() * pal.length)];
  return '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0').toUpperCase();
}

const svgLogoDataUrl = (innerSvg: string) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${innerSvg}</svg>`);

const PRESET_SHIRT_LOGOS: { id: string; label: string; dataUrl: string }[] = [
  {
    id: 'star',
    label: 'Bintang',
    dataUrl:
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><polygon points="64,10 80,46 118,50 90,76 98,114 64,96 30,114 38,76 10,50 48,46" fill="#FBBF24" stroke="#B45309" stroke-width="6" stroke-linejoin="round"/></svg>',
      ),
  },
  {
    id: 'crown',
    label: 'Mahkota',
    dataUrl:
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path d="M16 96 L24 38 L48 64 L64 26 L80 64 L104 38 L112 96 Z" fill="#F59E0B" stroke="#92400E" stroke-width="6" stroke-linejoin="round"/><rect x="18" y="96" width="92" height="14" rx="5" fill="#D97706"/></svg>',
      ),
  },
  {
    id: 'heart',
    label: 'Hati',
    dataUrl:
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path d="M64 112 C22 84 12 56 22 34 C30 18 52 18 64 36 C76 18 98 18 106 34 C116 56 106 84 64 112 Z" fill="#F43F5E" stroke="#9F1239" stroke-width="6" stroke-linejoin="round"/></svg>',
      ),
  },
  {
    id: 'bolt',
    label: 'Petir',
    dataUrl:
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><polygon points="72,10 26,70 58,70 48,118 102,56 68,56" fill="#38BDF8" stroke="#0369A1" stroke-width="6" stroke-linejoin="round"/></svg>',
      ),
  },
  {
    id: 'flame',
    label: 'Api',
    dataUrl: svgLogoDataUrl(
      '<path d="M68 12 C88 34 104 54 102 80 C100 102 84 116 64 116 C42 116 26 100 26 78 C26 58 38 42 48 34 C46 48 52 56 58 58 C56 38 60 22 68 12 Z" fill="#F97316" stroke="#9A3412" stroke-width="6" stroke-linejoin="round"/><path d="M64 62 C76 74 80 84 78 96 C76 106 70 110 64 110 C54 110 48 102 48 92 C48 80 56 70 64 62 Z" fill="#FDE047"/>',
    ),
  },
  {
    id: 'shield',
    label: 'Perisai',
    dataUrl: svgLogoDataUrl(
      '<path d="M64 12 L106 28 V62 C106 90 86 108 64 116 C42 108 22 90 22 62 V28 Z" fill="#2563EB" stroke="#1E3A8A" stroke-width="6" stroke-linejoin="round"/><path d="M64 24 L94 36 V62 C94 82 80 96 64 103 Z" fill="#60A5FA" opacity="0.45"/><polygon points="64,42 70,56 85,58 74,68 77,83 64,75 51,83 54,68 43,58 58,56" fill="#FBBF24"/>',
    ),
  },
  {
    id: 'skull',
    label: 'Tengkorak',
    dataUrl: svgLogoDataUrl(
      '<path d="M64 14 C36 14 22 34 22 58 C22 74 30 86 42 92 V108 H86 V92 C98 86 106 74 106 58 C106 34 92 14 64 14 Z" fill="#F8FAFC" stroke="#1E293B" stroke-width="6" stroke-linejoin="round"/><circle cx="46" cy="58" r="11" fill="#1E293B"/><circle cx="82" cy="58" r="11" fill="#1E293B"/><polygon points="64,70 57,82 71,82" fill="#1E293B"/><path d="M52 96 V108 M64 96 V108 M76 96 V108" stroke="#1E293B" stroke-width="5" stroke-linecap="round"/>',
    ),
  },
  {
    id: 'sword',
    label: 'Pedang',
    dataUrl: svgLogoDataUrl(
      '<path d="M98 18 L110 30 L56 84 L44 72 Z" fill="#E2E8F0" stroke="#334155" stroke-width="5" stroke-linejoin="round"/><path d="M34 62 L66 94" stroke="#D97706" stroke-width="10" stroke-linecap="round"/><path d="M44 84 L24 104" stroke="#78350F" stroke-width="9" stroke-linecap="round"/><circle cx="22" cy="106" r="7" fill="#FBBF24" stroke="#78350F" stroke-width="4"/>',
    ),
  },
  {
    id: 'paw',
    label: 'Tapak',
    dataUrl: svgLogoDataUrl(
      '<ellipse cx="32" cy="48" rx="10" ry="14" transform="rotate(-18 32 48)" fill="#FB7185" stroke="#881337" stroke-width="5"/><ellipse cx="52" cy="30" rx="10" ry="14" transform="rotate(-6 52 30)" fill="#FB7185" stroke="#881337" stroke-width="5"/><ellipse cx="76" cy="30" rx="10" ry="14" transform="rotate(6 76 30)" fill="#FB7185" stroke="#881337" stroke-width="5"/><ellipse cx="96" cy="48" rx="10" ry="14" transform="rotate(18 96 48)" fill="#FB7185" stroke="#881337" stroke-width="5"/><path d="M64 56 C44 56 32 72 34 90 C36 104 48 110 64 106 C80 110 92 104 94 90 C96 72 84 56 64 56 Z" fill="#FB7185" stroke="#881337" stroke-width="5"/>',
    ),
  },
  {
    id: 'diamond',
    label: 'Berlian',
    dataUrl: svgLogoDataUrl(
      '<polygon points="36,24 92,24 114,52 64,110 14,52" fill="#22D3EE" stroke="#0E7490" stroke-width="6" stroke-linejoin="round"/><polyline points="14,52 114,52" fill="none" stroke="#0E7490" stroke-width="5"/><polyline points="36,24 48,52 64,110 80,52 92,24" fill="none" stroke="#ECFEFF" stroke-width="4" stroke-linejoin="round"/>',
    ),
  },
  {
    id: 'rocket',
    label: 'Roket',
    dataUrl: svgLogoDataUrl(
      '<path d="M64 14 C82 32 90 58 84 88 H44 C38 58 46 32 64 14 Z" fill="#F8FAFC" stroke="#1E293B" stroke-width="5" stroke-linejoin="round"/><path d="M44 68 L24 88 L42 92 Z" fill="#EF4444" stroke="#991B1B" stroke-width="4" stroke-linejoin="round"/><path d="M84 68 L104 88 L86 92 Z" fill="#EF4444" stroke="#991B1B" stroke-width="4" stroke-linejoin="round"/><circle cx="64" cy="52" r="11" fill="#38BDF8" stroke="#1E293B" stroke-width="4"/><path d="M54 92 L64 116 L74 92 Z" fill="#F97316"/>',
    ),
  },
  {
    id: 'moon',
    label: 'Bulan',
    dataUrl: svgLogoDataUrl(
      '<path d="M78 18 C46 22 24 48 28 78 C32 104 56 118 86 110 C64 106 50 86 52 62 C54 42 64 26 78 18 Z" fill="#FDE047" stroke="#A16207" stroke-width="6" stroke-linejoin="round"/><polygon points="92,30 96,40 106,42 98,49 100,59 92,54 84,59 86,49 78,42 88,40" fill="#FACC15" stroke="#A16207" stroke-width="3"/>',
    ),
  },
  {
    id: 'clover',
    label: 'Daun',
    dataUrl: svgLogoDataUrl(
      '<circle cx="64" cy="36" r="20" fill="#22C55E" stroke="#166534" stroke-width="5"/><circle cx="40" cy="64" r="20" fill="#22C55E" stroke="#166534" stroke-width="5"/><circle cx="88" cy="64" r="20" fill="#22C55E" stroke="#166534" stroke-width="5"/><circle cx="64" cy="64" r="12" fill="#4ADE80"/><path d="M64 76 C64 94 70 106 78 114" fill="none" stroke="#166534" stroke-width="7" stroke-linecap="round"/>',
    ),
  },
  {
    id: 'smile',
    label: 'Senyum',
    dataUrl: svgLogoDataUrl(
      '<circle cx="64" cy="64" r="48" fill="#FACC15" stroke="#A16207" stroke-width="6"/><circle cx="48" cy="52" r="7" fill="#1E293B"/><circle cx="80" cy="52" r="7" fill="#1E293B"/><path d="M40 74 C48 92 80 92 88 74" fill="none" stroke="#1E293B" stroke-width="7" stroke-linecap="round"/>',
    ),
  },
  {
    id: 'wings',
    label: 'Sayap',
    dataUrl: svgLogoDataUrl(
      '<path d="M58 70 C40 42 18 32 10 38 C18 52 24 58 34 64 C20 64 14 70 16 78 C28 80 38 78 48 80 C34 86 28 92 32 98 C44 96 54 90 60 84 Z" fill="#F8FAFC" stroke="#334155" stroke-width="4" stroke-linejoin="round"/><path d="M70 70 C88 42 110 32 118 38 C110 52 104 58 94 64 C108 64 114 70 112 78 C100 80 90 78 80 80 C94 86 100 92 96 98 C84 96 74 90 68 84 Z" fill="#F8FAFC" stroke="#334155" stroke-width="4" stroke-linejoin="round"/><circle cx="64" cy="74" r="10" fill="#F59E0B" stroke="#92400E" stroke-width="4"/>',
    ),
  },
  {
    id: 'music',
    label: 'Musik',
    dataUrl: svgLogoDataUrl(
      '<path d="M48 92 V32 L100 20 V80" fill="none" stroke="#7C3AED" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><path d="M48 44 L100 32" stroke="#A78BFA" stroke-width="6"/><circle cx="38" cy="94" r="14" fill="#8B5CF6" stroke="#4C1D95" stroke-width="5"/><circle cx="90" cy="82" r="14" fill="#8B5CF6" stroke="#4C1D95" stroke-width="5"/>',
    ),
  },
  {
    id: 'trophy',
    label: 'Piala',
    dataUrl: svgLogoDataUrl(
      '<path d="M32 24 H96 V52 C96 72 82 84 64 84 C46 84 32 72 32 52 Z" fill="#FBBF24" stroke="#B45309" stroke-width="6" stroke-linejoin="round"/><path d="M32 32 H16 C16 52 24 60 34 60 M96 32 H112 C112 52 104 60 94 60" fill="none" stroke="#B45309" stroke-width="6" stroke-linecap="round"/><rect x="56" y="84" width="16" height="16" fill="#D97706"/><rect x="38" y="100" width="52" height="14" rx="4" fill="#92400E"/>',
    ),
  },
  {
    id: 'target',
    label: 'Target',
    dataUrl: svgLogoDataUrl(
      '<circle cx="64" cy="64" r="48" fill="#EF4444" stroke="#991B1B" stroke-width="5"/><circle cx="64" cy="64" r="32" fill="#FFFFFF"/><circle cx="64" cy="64" r="16" fill="#EF4444"/><circle cx="64" cy="64" r="6" fill="#FEF08A"/>',
    ),
  },
];

const SHIRT_FONT_OPTIONS: {
  id: ShirtFontStyle;
  label: string;
  fontFamily: string;
  fontWeight: number;
}[] = [
  { id: 'bold', label: 'Bold', fontFamily: '"Plus Jakarta Sans", sans-serif', fontWeight: 800 },
  { id: 'clean', label: 'Clean', fontFamily: '"Outfit", sans-serif', fontWeight: 600 },
  { id: 'sport', label: 'Sport', fontFamily: '"Bebas Neue", sans-serif', fontWeight: 400 },
  { id: 'comic', label: 'Komik', fontFamily: '"Bangers", cursive', fontWeight: 400 },
  { id: 'pixel', label: 'Pixel', fontFamily: '"Press Start 2P", monospace', fontWeight: 400 },
  { id: 'serif', label: 'Serif', fontFamily: '"Playfair Display", serif', fontWeight: 700 },
  { id: 'script', label: 'Script', fontFamily: '"Pacifico", cursive', fontWeight: 400 },
  { id: 'cyber', label: 'Cyber', fontFamily: '"Orbitron", sans-serif', fontWeight: 800 },
  { id: 'stencil', label: 'Stensil', fontFamily: '"Black Ops One", sans-serif', fontWeight: 400 },
  { id: 'rounded', label: 'Bulat', fontFamily: '"Fredoka", sans-serif', fontWeight: 700 },
  { id: 'gothic', label: 'Gotik', fontFamily: '"UnifrakturMaguntia", serif', fontWeight: 400 },
  { id: 'mono', label: 'Mono', fontFamily: '"JetBrains Mono", monospace', fontWeight: 700 },
];

export const RightInspectorPanel: React.FC<RightInspectorPanelProps> = ({
  config,
  catalog,
  selectedSlot,
  onSelectSlot,
  onUpdateSlotColors,
  onUpdateSlotTransform,
  onUpdateHairStyle,
  onUpdateProportions,
  onResetProportions,
  onUpdateSkinColor,
  onUpdateHeadModel,
  onUpdateCustomHead,
  onUpdateFaceConfig,
  onUpdateShirtDecals,
  onSelectPlainTee,
  onUpdatePersonality,
  onUpdateMood,
  onQuickSave,
  onRemoveHat,
  onOpenHatCatalog,
}) => {
  const [decalSide, setDecalSide] = useState<'front' | 'back'>('front');
  const assetMap = useMemo(() => new Map(catalog.map((a) => [a.id, a])), [catalog]);
  const isCustomGlbHead = config.headModel === 'custom_glb';
  const isKartunHead =
    !isCustomGlbHead &&
    (config.headModel === 'anime' ||
      (config.headModel as string) === 'dummy13' ||
      (!config.headModel && config.baseModel === 'base_05'));
  const visibleProportionSliders = useMemo(() => {
    if (isCustomGlbHead) {
      return PROPORTION_SLIDER_DEFS.filter((item) => !HEAD_SHAPE_ONLY_KEYS.has(item.key));
    }
    if (isKartunHead) {
      return PROPORTION_SLIDER_DEFS
        .filter((item) => !BLOCK_HEAD_CHAMFER_KEYS.has(item.key))
        .map((item) => {
          if (item.key === 'headWidth') {
            return { ...item, label: 'Lebar Cylinder Kepala', minLabel: 'Ramping', maxLabel: 'Lebar', min: 0.50, max: 1.70 };
          }
          if (item.key === 'headHeight') {
            return { ...item, label: 'Panjang Cylinder Kepala', minLabel: 'Pendek', maxLabel: 'Panjang', min: 0.55, max: 1.85 };
          }
          if (item.key === 'headDepth') {
            return { ...item, label: 'Tebal Samping Cylinder', minLabel: 'Tipis', maxLabel: 'Tebal', min: 0.45, max: 1.65 };
          }
          return item;
        });
    }
    return PROPORTION_SLIDER_DEFS;
  }, [isCustomGlbHead, isKartunHead]);
  const bodyProps: BodyProportionsConfig = {
    ...DEFAULT_BODY_PROPORTIONS,
    ...(config.proportions || {}),
    calves: config.proportions?.calves ?? config.proportions?.legs ?? DEFAULT_BODY_PROPORTIONS.calves,
  };

  const shirtDecals: ShirtDecalsConfig = {
    front: { ...DEFAULT_SHIRT_DECAL_SIDE, ...(config.clothing.top.shirtDecals?.front || {}) },
    back: { ...DEFAULT_SHIRT_DECAL_SIDE, ...(config.clothing.top.shirtDecals?.back || {}) },
  };
  const activeDecalSide: ShirtDecalSideConfig = shirtDecals[decalSide];
  const updateActiveDecalSide = (patch: Partial<ShirtDecalSideConfig>) => {
    if (!onUpdateShirtDecals) return;
    onUpdateShirtDecals({
      ...shirtDecals,
      [decalSide]: { ...activeDecalSide, ...patch },
    });
  };
  const topAssetKind = assetMap.get(config.clothing.top.assetId)?.modelKind || config.clothing.top.assetId;
  const isOpenJacketEquipped = topAssetKind === 'top_hoodie' || topAssetKind === 'top_jacket';

  // Resolve active part colors & transform
  const activePart = useMemo(() => {
    if (selectedSlot === 'hair') {
      const isCustomHair = config.hair.assetId === 'hair_custom_glb' && Boolean(config.hair.customGlb?.id);
      return {
        label: isCustomHair
          ? config.hair.customGlb?.fileName || 'Custom Hair GLB'
          : assetMap.get(config.hair.assetId)?.name || 'Hair',
        colors: config.hair.colors,
        transform: config.hair.transform,
        supportsPatterns: false,
        isNoHat: false,
        isGlasses: false,
      };
    }
    if (selectedSlot === 'headwear' || selectedSlot === 'top' || selectedSlot === 'bottom' || selectedSlot === 'shoes') {
      const part = config.clothing[selectedSlot];
      return {
        label: assetMap.get(part.assetId)?.name || selectedSlot,
        colors: part.colors,
        transform: part.transform,
        supportsPatterns: selectedSlot !== 'headwear' || part.assetId !== 'hat_none',
        isNoHat: selectedSlot === 'headwear' && part.assetId === 'hat_none',
        isGlasses: false,
      };
    }
    if (selectedSlot === 'signature') {
      return {
        label: assetMap.get(config.signature.assetId)?.name || 'Signature',
        colors: config.signature.colors,
        transform: config.signature.transform,
        supportsPatterns: false,
        isNoHat: false,
        isGlasses: false,
      };
    }
    if (selectedSlot.startsWith('acc:')) {
      const id = selectedSlot.slice(4);
      const asset = assetMap.get(id);
      const custom = config.accessoryCustomizations[id];
      return {
        label: asset?.name || id,
        colors: custom?.colors || asset?.defaultColors || config.clothing.top.colors,
        transform: custom?.transform || { ...DEFAULT_TRANSFORM },
        supportsPatterns: false,
        isNoHat: false,
        isGlasses: asset?.slot === 'head_face',
      };
    }
    if (selectedSlot.startsWith('sp:')) {
      const id = selectedSlot.slice(3);
      const asset = assetMap.get(id);
      const custom = config.specialCustomizations[id];
      return {
        label: asset?.name || id,
        colors: custom?.colors || asset?.defaultColors || config.clothing.top.colors,
        transform: custom?.transform || { ...DEFAULT_TRANSFORM },
        supportsPatterns: false,
        isNoHat: false,
        isGlasses: false,
      };
    }
    return null;
  }, [selectedSlot, config, assetMap]);

  const slotChips = useMemo(() => {
    const items: { key: string; label: string }[] = [
      { key: 'base', label: 'Base & Mood' },
      { key: 'headwear', label: 'Topi / Hat' },
      { key: 'hair', label: 'Hair' },
      { key: 'top', label: 'Top' },
      { key: 'bottom', label: 'Bottom' },
      { key: 'shoes', label: 'Shoes' },
      { key: 'signature', label: 'Signature' },
    ];
    config.accessories.forEach((id) => {
      const a = assetMap.get(id);
      if (a) items.push({ key: `acc:${id}`, label: a.name.split(' ')[0] });
    });
    config.specialItems.forEach((id) => {
      const a = assetMap.get(id);
      if (a) items.push({ key: `sp:${id}`, label: a.name.split(' ')[0] });
    });
    return items;
  }, [config.accessories, config.specialItems, assetMap]);

  const updateColorField = (field: 'primary' | 'secondary' | 'accent' | 'patternColor', val: string) => {
    if (!activePart) return;
    onUpdateSlotColors(selectedSlot, { ...activePart.colors, [field]: val });
  };

  const renderColorControl = (
    label: string,
    field: 'primary' | 'secondary' | 'accent' | 'patternColor',
    value: string,
  ) => {
    const rgb = hexToRgb(value);
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-700">{label}</span>
          <div className="flex items-center gap-1.5">
            <input
              type="color"
              value={/^#[0-9A-Fa-f]{6}$/.test(value) ? value : '#3B82F6'}
              onChange={(e) => updateColorField(field, e.target.value.toUpperCase())}
              className="w-6 h-6 rounded border border-slate-200 cursor-pointer p-0 bg-transparent"
            />
            <input
              type="text"
              value={value}
              onChange={(e) => updateColorField(field, e.target.value)}
              className="w-20 px-2 py-0.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
        {/* RGB quick inputs */}
        <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono">
          {(['r', 'g', 'b'] as const).map((ch) => (
            <label key={ch} className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
              <span className="text-slate-400 uppercase">{ch}</span>
              <input
                type="number"
                min={0}
                max={255}
                value={rgb[ch]}
                onChange={(e) => {
                  const next = { ...rgb, [ch]: Number(e.target.value) || 0 };
                  updateColorField(field, rgbToHex(next.r, next.g, next.b));
                }}
                className="w-full bg-transparent text-slate-700 focus:outline-none tabular-nums"
              />
            </label>
          ))}
        </div>
      </div>
    );
  };

  return (
    <aside className="w-[min(19rem,85vw)] max-w-full shrink-0 bg-white border-l border-slate-200 flex flex-col h-full min-h-0 overflow-hidden">
      {/* Selected Target Switcher */}
      <div className="p-3 border-b border-slate-200 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-900">Inspector</h2>
          <button
            onClick={onQuickSave}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
        </div>
        <div className="flex flex-wrap gap-1">
          {slotChips.map((s) => (
            <button
              key={s.key}
              onClick={() => onSelectSlot(s.key)}
              className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                selectedSlot === s.key
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto studio-scroll p-3 space-y-5">
        {activePart ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500">Selected Part</div>
                <div className="text-sm font-semibold text-slate-900 truncate">{activePart.label}</div>
              </div>
              {!activePart.isNoHat && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {selectedSlot === 'headwear' && onRemoveHat && (
                    <button
                      onClick={onRemoveHat}
                      className="px-2.5 py-1 text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      title="Lepas Topi (Tanpa Topi)"
                    >
                      Tanpa Topi
                    </button>
                  )}
                  <button
                    onClick={() =>
                      onUpdateSlotColors(selectedSlot, {
                        ...activePart.colors,
                        primary: randomHex(),
                        secondary: randomHex(),
                        accent: randomHex(),
                        patternColor: randomHex(),
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors cursor-pointer"
                    title="Randomize Part Colors"
                  >
                    <Dices className="w-3.5 h-3.5" />
                    Random
                  </button>
                </div>
              )}
            </div>

            {activePart.isNoHat ? (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div>
                  <div className="text-xs font-semibold text-slate-900">Mode Tanpa Topi Aktif</div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Karakter tampil polos tanpa topi sehingga gaya rambut terlihat penuh.
                  </p>
                </div>
                {onOpenHatCatalog && (
                  <button
                    onClick={onOpenHatCatalog}
                    className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Pilih Model Topi
                  </button>
                )}
              </div>
            ) : (
              <>

            {/* Preset Swatches */}
            <div>
              <div className="text-xs font-medium text-slate-700 mb-1.5">Preset Colors (Primary)</div>
              <div className="flex flex-wrap gap-1.5">
                {COLOR_PALETTES.studio.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => updateColorField('primary', hex)}
                    className={`w-6 h-6 rounded-md border transition-transform hover:scale-110 cursor-pointer ${
                      activePart.colors.primary.toUpperCase() === hex ? 'ring-2 ring-blue-500 border-white' : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: hex }}
                    title={hex}
                  />
                ))}
              </div>
            </div>

            {/* 4 Color Channels */}
            <div className="space-y-3 pt-2 border-t border-slate-100">
              {renderColorControl('Primary Color', 'primary', activePart.colors.primary)}
              {renderColorControl('Secondary Color', 'secondary', activePart.colors.secondary)}
              {renderColorControl('Accent Color', 'accent', activePart.colors.accent)}
              {activePart.supportsPatterns &&
                renderColorControl('Pattern Color', 'patternColor', activePart.colors.patternColor)}
            </div>

            {/* Hair Color Mode & Finish (Normal, Matte, Glossy, Metallic, Pearl, Neon, Kristal) */}
            {selectedSlot === 'hair' && config.hair.assetId !== 'hair_none' && onUpdateHairStyle && (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                {config.hair.assetId === 'hair_custom_glb' && config.hair.customGlb && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-900">Mode Warna GLB</div>
                    <div className="grid grid-cols-3 gap-1">
                      {HAIR_COLOR_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            onUpdateHairStyle({
                              customGlb: { ...config.hair.customGlb!, colorMode: m.id },
                            })
                          }
                          className={`px-1.5 py-1 text-[11px] rounded-md border cursor-pointer truncate ${
                            config.hair.customGlb!.colorMode === m.id
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-900">Efek Bahan Rambut</div>
                  <div className="grid grid-cols-4 gap-1">
                    {HAIR_FINISH_MODES.map((f) => {
                      const activeFinish =
                        config.hair.assetId === 'hair_custom_glb' && config.hair.customGlb
                          ? config.hair.customGlb.finish
                          : config.hair.finish ?? 'normal';
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() =>
                            config.hair.assetId === 'hair_custom_glb' && config.hair.customGlb
                              ? onUpdateHairStyle({
                                  finish: f.id,
                                  customGlb: { ...config.hair.customGlb, finish: f.id },
                                })
                              : onUpdateHairStyle({ finish: f.id })
                          }
                          className={`px-1 py-1 text-[10px] font-medium rounded-md border cursor-pointer truncate ${
                            activeFinish === f.id
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {config.hair.assetId === 'hair_custom_glb' && (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900">Ukuran & Posisi GLB</span>
                      <button
                        type="button"
                        onClick={() => onUpdateSlotTransform('hair', { ...DEFAULT_TRANSFORM })}
                        className="text-[10px] text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                        <span>Skala Keseluruhan</span>
                        <span>{((activePart.transform.scale[0] + activePart.transform.scale[1] + activePart.transform.scale[2]) / 3).toFixed(2)}×</span>
                      </div>
                      <input
                        type="range"
                        min={0.35}
                        max={2.2}
                        step={0.02}
                        value={(activePart.transform.scale[0] + activePart.transform.scale[1] + activePart.transform.scale[2]) / 3}
                        onChange={(e) => {
                          const s = parseFloat(e.target.value);
                          onUpdateSlotTransform('hair', { ...activePart.transform, scale: [s, s, s] });
                        }}
                        className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                      />
                    </div>
                    {(['Posisi X', 'Posisi Y', 'Posisi Z'] as const).map((lbl, idx) => (
                      <div key={lbl} className="space-y-0.5">
                        <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                          <span>{lbl}</span>
                          <span>{activePart.transform.position[idx].toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={idx === 1 ? -0.5 : -0.45}
                          max={idx === 1 ? 0.5 : 0.45}
                          step={0.01}
                          value={activePart.transform.position[idx]}
                          onChange={(e) => {
                            const pos: [number, number, number] = [...activePart.transform.position] as [number, number, number];
                            pos[idx] = parseFloat(e.target.value);
                            onUpdateSlotTransform('hair', { ...activePart.transform, position: pos });
                          }}
                          className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                        />
                      </div>
                    ))}
                    <div className="space-y-0.5">
                      <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                        <span>Putar (Rotasi Y)</span>
                        <span>{Math.round(activePart.transform.rotation[1])}°</span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={5}
                        value={activePart.transform.rotation[1]}
                        onChange={(e) => {
                          const rot: [number, number, number] = [...activePart.transform.rotation] as [number, number, number];
                          rot[1] = parseFloat(e.target.value);
                          onUpdateSlotTransform('hair', { ...activePart.transform, rotation: rot });
                        }}
                        className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Original Patterns */}
            {activePart.supportsPatterns && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-900">Surface Pattern</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {PATTERNS.map((pat) => (
                    <button
                      key={pat.id}
                      onClick={() =>
                        onUpdateSlotColors(selectedSlot, { ...activePart.colors, pattern: pat.id })
                      }
                      className={`px-2 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                        activePart.colors.pattern === pat.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {pat.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Glasses Vertical Position Slider when inspecting glasses */}
            {activePart.isGlasses && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">Posisi Kacamata (Naik / Turun)</span>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {(config.face.glassesOffsetY ?? 0) >= 0
                      ? `+${(config.face.glassesOffsetY ?? 0).toFixed(3)}`
                      : (config.face.glassesOffsetY ?? 0).toFixed(3)}
                  </span>
                </div>
                <input
                  type="range"
                  min={-0.16}
                  max={0.16}
                  step={0.005}
                  value={config.face.glassesOffsetY ?? 0}
                  onChange={(e) =>
                    onUpdateFaceConfig({ glassesOffsetY: parseFloat(e.target.value) })
                  }
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Turun</span>
                  <span>Naik</span>
                </div>
              </div>
            )}

            {/* Shirt Logo & Text Customizer (Front & Back) */}
            {selectedSlot === 'top' && onUpdateShirtDecals && (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">Logo & Tulisan Kaos</span>
                  {isOpenJacketEquipped && onSelectPlainTee && (
                    <button
                      onClick={onSelectPlainTee}
                      className="px-2 py-0.5 text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer"
                    >
                      Pakai Kaos Polos
                    </button>
                  )}
                </div>

                {isOpenJacketEquipped && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    Jaket terbuka sedang aktif. Pilih Kaos Polos agar logo & tulisan depan/belakang terlihat penuh.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-lg">
                  {(['front', 'back'] as const).map((side) => (
                    <button
                      key={side}
                      onClick={() => setDecalSide(side)}
                      className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        decalSide === side
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {side === 'front' ? 'Depan (Front)' : 'Belakang (Back)'}
                    </button>
                  ))}
                </div>

                {/* Custom Text */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-700">Tulisan Kaos</span>
                    {activeDecalSide.text && (
                      <button
                        onClick={() => updateActiveDecalSide({ text: '' })}
                        className="text-[10px] text-rose-600 hover:text-rose-700 cursor-pointer"
                      >
                        Hapus Teks
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    value={activeDecalSide.text}
                    onChange={(e) => updateActiveDecalSide({ text: e.target.value })}
                    placeholder={
                      decalSide === 'front'
                        ? 'Contoh: KOBI STUDIO'
                        : 'Contoh: TEAM 01'
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 resize-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-600">Warna Teks</span>
                    <div className="flex items-center gap-1.5">
                      {['#1E293B', '#FFFFFF', '#EF4444', '#2563EB', '#F59E0B'].map((hex) => (
                        <button
                          key={hex}
                          onClick={() => updateActiveDecalSide({ textColor: hex })}
                          className={`w-4 h-4 rounded border cursor-pointer ${
                            activeDecalSide.textColor.toUpperCase() === hex
                              ? 'ring-2 ring-blue-500 border-white'
                              : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                      <input
                        type="color"
                        value={activeDecalSide.textColor}
                        onChange={(e) =>
                          updateActiveDecalSide({ textColor: e.target.value.toUpperCase() })
                        }
                        className="w-5 h-5 rounded border border-slate-200 cursor-pointer p-0"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] text-slate-600 block">Jenis Font</span>
                    <div className="grid grid-cols-3 gap-1">
                      {SHIRT_FONT_OPTIONS.map((font) => (
                        <button
                          key={font.id}
                          onClick={() => updateActiveDecalSide({ fontStyle: font.id })}
                          style={{ fontFamily: font.fontFamily, fontWeight: font.fontWeight }}
                          className={`py-1.5 px-1 text-[11px] leading-tight rounded border truncate cursor-pointer transition-colors ${
                            activeDecalSide.fontStyle === font.id
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                          title={`Font ${font.label}`}
                        >
                          {font.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-600">Warna Stroke</span>
                      <div className="flex items-center gap-1.5">
                        {['#FFFFFF', '#0F172A', '#EF4444', '#F59E0B', '#38BDF8'].map((hex) => (
                          <button
                            key={hex}
                            onClick={() =>
                              updateActiveDecalSide({
                                strokeColor: hex,
                                strokeWidth:
                                  (activeDecalSide.strokeWidth ?? 0) > 0
                                    ? activeDecalSide.strokeWidth
                                    : 3,
                              })
                            }
                            className={`w-4 h-4 rounded border cursor-pointer ${
                              (activeDecalSide.strokeColor || '#FFFFFF').toUpperCase() === hex
                                ? 'ring-2 ring-blue-500 border-white'
                                : 'border-slate-300'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                        <input
                          type="color"
                          value={activeDecalSide.strokeColor || '#FFFFFF'}
                          onChange={(e) =>
                            updateActiveDecalSide({
                              strokeColor: e.target.value.toUpperCase(),
                              strokeWidth:
                                (activeDecalSide.strokeWidth ?? 0) > 0
                                  ? activeDecalSide.strokeWidth
                                  : 3,
                            })
                          }
                          className="w-5 h-5 rounded border border-slate-200 cursor-pointer p-0"
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                        <span>Ketebalan Stroke</span>
                        <span>
                          {(activeDecalSide.strokeWidth ?? 0) === 0
                            ? 'Mati'
                            : `${(activeDecalSide.strokeWidth ?? 0).toFixed(1)}px`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={14}
                        step={0.5}
                        value={activeDecalSide.strokeWidth ?? 0}
                        onChange={(e) =>
                          updateActiveDecalSide({ strokeWidth: parseFloat(e.target.value) })
                        }
                        className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>Ukuran Teks</span>
                      <span>{activeDecalSide.fontSize.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={2.0}
                      step={0.05}
                      value={activeDecalSide.fontSize}
                      onChange={(e) =>
                        updateActiveDecalSide({ fontSize: parseFloat(e.target.value) })
                      }
                      className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                    />
                  </div>
                </div>

                {/* Custom Logo Upload & Quick Icons */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-700">Logo Gambar</span>
                    {activeDecalSide.logoDataUrl && (
                      <button
                        onClick={() => updateActiveDecalSide({ logoDataUrl: undefined })}
                        className="inline-flex items-center gap-1 text-[10px] text-rose-600 hover:text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Hapus Logo
                      </button>
                    )}
                  </div>
                  <label className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg cursor-pointer transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Logo Sendiri</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === 'string') {
                            updateActiveDecalSide({ logoDataUrl: reader.result });
                          }
                        };
                        reader.readAsDataURL(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <div className="grid grid-cols-6 gap-1.5">
                    {PRESET_SHIRT_LOGOS.map((preset) => (
                      <button
                        key={preset.id}
                        onClick={() => updateActiveDecalSide({ logoDataUrl: preset.dataUrl })}
                        title={`Logo ${preset.label}`}
                        className={`aspect-square rounded-lg border flex items-center justify-center p-1.5 cursor-pointer transition-colors ${
                          activeDecalSide.logoDataUrl === preset.dataUrl
                            ? 'bg-blue-50 border-blue-500 ring-1 ring-blue-500'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <img src={preset.dataUrl} alt={preset.label} className="w-full h-full object-contain" />
                      </button>
                    ))}
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>Ukuran Logo</span>
                      <span>{activeDecalSide.logoScale.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.3}
                      max={1.8}
                      step={0.05}
                      value={activeDecalSide.logoScale}
                      onChange={(e) =>
                        updateActiveDecalSide({ logoScale: parseFloat(e.target.value) })
                      }
                      className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                    />
                  </div>
                </div>

                {/* Vertical Placement */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>Posisi Vertikal ({decalSide === 'front' ? 'Depan' : 'Belakang'})</span>
                    <span>{activeDecalSide.offsetY.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={-0.35}
                    max={0.35}
                    step={0.02}
                    value={activeDecalSide.offsetY}
                    onChange={(e) =>
                      updateActiveDecalSide({ offsetY: parseFloat(e.target.value) })
                    }
                    className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>Bawah</span>
                    <span>Atas</span>
                  </div>
                </div>
              </div>
            )}

            {/* Body & Part Slim/Fatten Proportions */}
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">Bentuk Bagian (Kurus / Gemuk)</span>
                <button
                  onClick={() => {
                    onResetProportions();
                    onUpdateSlotTransform(selectedSlot, { ...DEFAULT_TRANSFORM });
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>

              {onUpdateHeadModel && (
                <HeadModelSelector
                  headModel={config.headModel}
                  baseModel={config.baseModel}
                  customHead={config.customHead}
                  onUpdateHeadModel={onUpdateHeadModel}
                  onUpdateCustomHead={onUpdateCustomHead}
                  hideKartunSliders
                />
              )}

              {visibleProportionSliders.map((item) => (
                <div key={item.key} className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>{item.label}</span>
                    <span>{bodyProps[item.key].toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={item.min}
                    max={item.max}
                    step={0.01}
                    value={bodyProps[item.key]}
                    onChange={(e) =>
                      onUpdateProportions({ [item.key]: parseFloat(e.target.value) })
                    }
                    className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>{item.minLabel}</span>
                    <span>{item.maxLabel}</span>
                  </div>
                </div>
              ))}

              {selectedSlot !== 'top' && selectedSlot !== 'bottom' && (
                <div className="space-y-1 pt-1 border-t border-slate-100">
                  <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>Ketebalan {activePart.label}</span>
                    <span>{activePart.transform.scale[0].toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.65}
                    max={1.45}
                    step={0.02}
                    value={activePart.transform.scale[0]}
                    onChange={(e) => {
                      const s = parseFloat(e.target.value);
                      onUpdateSlotTransform(selectedSlot, {
                        ...activePart.transform,
                        scale: [s, activePart.transform.scale[1], s],
                      });
                    }}
                    className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>Ramping</span>
                    <span>Lebar</span>
                  </div>
                </div>
              )}
            </div>
              </>
            )}
          </>
        ) : (
          /* Base, Skin, Personality & Mood Controls */
          <div className="space-y-5">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 mb-2">Skin / Chassis Tone</h3>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {COLOR_PALETTES.skinTones.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => onUpdateSkinColor(hex)}
                    className={`w-6 h-6 rounded-md border cursor-pointer ${
                      config.skinColor.toUpperCase() === hex ? 'ring-2 ring-blue-500 border-white' : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <input
                  type="color"
                  value={config.skinColor}
                  onChange={(e) => onUpdateSkinColor(e.target.value.toUpperCase())}
                  className="w-6 h-6 rounded border border-slate-200 cursor-pointer p-0"
                />
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900">Bentuk Bagian (Kurus / Gemuk)</h3>
                <button
                  onClick={onResetProportions}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>
              {onUpdateHeadModel && (
                <HeadModelSelector
                  headModel={config.headModel}
                  baseModel={config.baseModel}
                  customHead={config.customHead}
                  onUpdateHeadModel={onUpdateHeadModel}
                  onUpdateCustomHead={onUpdateCustomHead}
                  hideKartunSliders
                />
              )}
              {visibleProportionSliders.map((item) => (
                <div key={item.key} className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>{item.label}</span>
                    <span>{bodyProps[item.key].toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={item.min}
                    max={item.max}
                    step={0.01}
                    value={bodyProps[item.key]}
                    onChange={(e) =>
                      onUpdateProportions({ [item.key]: parseFloat(e.target.value) })
                    }
                    className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>{item.minLabel}</span>
                    <span>{item.maxLabel}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <h3 className="text-xs font-semibold text-slate-900">Face Behavior & Blush</h3>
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
                  onChange={(e) =>
                    onUpdateFaceConfig({ eyeSize: parseFloat(e.target.value) })
                  }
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
                  onChange={(e) =>
                    onUpdateFaceConfig({ eyeOffsetY: parseInt(e.target.value, 10) })
                  }
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                  <span>Posisi Kacamata (Naik / Turun)</span>
                  <span>
                    {(config.face.glassesOffsetY ?? 0) >= 0
                      ? `+${(config.face.glassesOffsetY ?? 0).toFixed(3)}`
                      : (config.face.glassesOffsetY ?? 0).toFixed(3)}
                  </span>
                </div>
                <input
                  type="range"
                  min={-0.16}
                  max={0.16}
                  step={0.005}
                  value={config.face.glassesOffsetY ?? 0}
                  onChange={(e) =>
                    onUpdateFaceConfig({ glassesOffsetY: parseFloat(e.target.value) })
                  }
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Turun</span>
                  <span>Naik</span>
                </div>
              </div>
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
                  onChange={(e) =>
                    onUpdateFaceConfig({ eyebrowThickness: parseFloat(e.target.value) })
                  }
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
              </div>
              <div className="space-y-1">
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
                  onChange={(e) =>
                    onUpdateFaceConfig({ noseSize: parseFloat(e.target.value) })
                  }
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                  <span>Cheek Blush</span>
                  <span>{Math.round(config.face.blushIntensity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={config.face.blushIntensity}
                  onChange={(e) =>
                    onUpdateFaceConfig({ blushIntensity: parseFloat(e.target.value) })
                  }
                  className="w-full accent-rose-500 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-700">Eye Color</span>
                <input
                  type="color"
                  value={config.face.eyeColor}
                  onChange={(e) => onUpdateFaceConfig({ eyeColor: e.target.value })}
                  className="w-6 h-6 rounded border border-slate-200 cursor-pointer p-0"
                />
              </div>
              <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                <span>Auto Blink Animation</span>
                <input
                  type="checkbox"
                  checked={config.face.autoBlink}
                  onChange={(e) => onUpdateFaceConfig({ autoBlink: e.target.checked })}
                  className="accent-blue-600 rounded"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                <span>Cursor Eye Tracking</span>
                <input
                  type="checkbox"
                  checked={config.face.eyeTracking}
                  onChange={(e) => onUpdateFaceConfig({ eyeTracking: e.target.checked })}
                  className="accent-blue-600 rounded"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                <span>Idle Micro-Expressions</span>
                <input
                  type="checkbox"
                  checked={config.face.randomIdleExpressions}
                  onChange={(e) =>
                    onUpdateFaceConfig({ randomIdleExpressions: e.target.checked })
                  }
                  className="accent-blue-600 rounded"
                />
              </label>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <h3 className="text-xs font-semibold text-slate-900">Personality (Idle Gesture)</h3>
              <div className="grid grid-cols-2 gap-1.5">
                {PERSONALITY_LIST.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => onUpdatePersonality(p.id)}
                    title={p.summary}
                    className={`px-2.5 py-1.5 text-xs rounded-lg border text-left transition-colors cursor-pointer ${
                      config.personality === p.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <h3 className="text-xs font-semibold text-slate-900">Character Mood</h3>
              <div className="flex flex-wrap gap-1.5">
                {MOOD_LIST.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => onUpdateMood(m.id)}
                    className={`px-2.5 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                      config.mood === m.id
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
