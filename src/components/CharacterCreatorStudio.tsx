import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Dices,
  Download,
  FolderOpen,
  Gamepad2,
  Grid2x2,
  Image as ImageIcon,
  LayoutGrid,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  RotateCcw,
  SlidersHorizontal,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CHARACTER_PRESETS,
  COLOR_PALETTES,
  DEFAULT_BODY_PROPORTIONS,
  DEFAULT_CHARACTER_CONFIG,
  DEFAULT_TRANSFORM,
  EMOTION_PRESETS,
  makeColors,
} from '@/src/assets/characters/catalog';
import { AssetEditorView } from '@/src/components/AssetEditorModal';
import { BottomStudioDock } from '@/src/components/BottomStudioDock';
import { CatalogTab, LeftCatalogPanel } from '@/src/components/LeftCatalogPanel';
import { RightInspectorPanel } from '@/src/components/RightInspectorPanel';
import { SaveLoadModal } from '@/src/components/SaveLoadModal';
import { StudioSheetView } from '@/src/components/StudioSheetView';
import { TurnaroundModal } from '@/src/components/TurnaroundModal';
import type { User as FirebaseUser } from 'firebase/auth';
import { Viewport3D, Viewport3DHandle } from '@/src/components/Viewport3D';
import { downloadDataUrl } from '@/src/engine/characterApi';
import {
  loadAllAssets,
  saveActiveCharacter,
  saveAssetOverrides,
} from '@/src/storage/studioStorage';
import {
  characterTemplateManager,
  SavedCharacterTemplate,
} from '@/src/systems/CharacterTemplateManager';
import {
  AnimationId,
  BackgroundId,
  BodyProportionsConfig,
  CameraPresetId,
  CharacterConfig,
  ColorConfig,
  CustomHairGlbConfig,
  CustomHeadGlbConfig,
  EmotionId,
  HairFinishType,
  ModularAsset,
  MoodId,
  PersonalityId,
  ShirtDecalsConfig,
  StudioStats,
  TransformConfig,
} from '@/src/types/character';

type ViewMode = 'sheet' | 'creator' | 'sandbox';

const BACKGROUNDS: { id: BackgroundId; label: string }[] = [
  { id: 'sunny_village', label: 'Village' },
  { id: 'studio_sky', label: 'Sky' },
  { id: 'warm_studio', label: 'Warm' },
  { id: 'night_plaza', label: 'Night' },
  { id: 'blueprint_grid', label: 'Grid' },
];

const CAMERA_BUTTONS: { id: CameraPresetId; label: string }[] = [
  { id: 'hero', label: '3/4' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'back', label: 'Back' },
  { id: 'face', label: 'Face' },
];

function cloneConfig(cfg: CharacterConfig): CharacterConfig {
  return JSON.parse(JSON.stringify(cfg));
}

export interface CharacterCreatorStudioProps {
  config: CharacterConfig;
  authUser: FirebaseUser | null;
  onChangeConfig: (next: CharacterConfig) => void;
  onClose: () => void;
}

export default function CharacterCreatorStudio({
  config: externalConfig,
  authUser,
  onChangeConfig,
  onClose,
}: CharacterCreatorStudioProps) {
  const [catalog, setCatalog] = useState<ModularAsset[]>(() => loadAllAssets());
  const [config, setConfig] = useState<CharacterConfig>(() => cloneConfig(externalConfig));
  const [userTemplates, setUserTemplates] = useState<SavedCharacterTemplate[]>(() =>
    characterTemplateManager.getCachedTemplates(authUser),
  );
  const [loadingTemplates, setLoadingTemplates] = useState<boolean>(false);
  const [savingTemplate, setSavingTemplate] = useState<boolean>(false);

  // Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<CharacterConfig[]>([]);
  const [redoStack, setRedoStack] = useState<CharacterConfig[]>([]);

  // Studio UI states
  const [viewMode, setViewMode] = useState<ViewMode>('creator');
  const [activeTab, setActiveTab] = useState<CatalogTab>('base');
  const [selectedSlot, setSelectedSlot] = useState<string>('top');
  const [activeAnimation, setActiveAnimation] = useState<AnimationId>('idle');
  const [background, setBackground] = useState<BackgroundId>('sunny_village');
  const checkCompactViewport = () =>
    typeof window !== 'undefined' &&
    (window.innerWidth < 1024 || window.innerHeight > window.innerWidth);
  const checkOverlaySidebar = () =>
    typeof window !== 'undefined' &&
    (window.innerWidth < 640 || window.innerHeight > window.innerWidth);

  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(checkCompactViewport);
  const [isOverlaySidebar, setIsOverlaySidebar] = useState<boolean>(checkOverlaySidebar);
  const [showLeftPanel, setShowLeftPanel] = useState<boolean>(() => !checkCompactViewport());
  const [showRightPanel, setShowRightPanel] = useState<boolean>(() => !checkCompactViewport());
  const [showAnimationStrip, setShowAnimationStrip] = useState<boolean>(false);
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [stats, setStats] = useState<StudioStats>({
    triangles: 0,
    materials: 0,
    drawCalls: 0,
    activeParts: 0,
  });
  const [sandboxInfo, setSandboxInfo] = useState<{ actionLabel: string; nearbyProp: string | null }>({
    actionLabel: 'idle',
    nearbyProp: null,
  });

  // Modals & Toast
  const [showAssetEditor, setShowAssetEditor] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [turnaroundImg, setTurnaroundImg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const viewportRef = useRef<Viewport3DHandle>(null);

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    let wasCompact = checkCompactViewport();
    const handleResize = () => {
      const nextCompact = checkCompactViewport();
      setIsCompactViewport(nextCompact);
      setIsOverlaySidebar(checkOverlaySidebar());
      if (nextCompact && !wasCompact) {
        setShowLeftPanel(false);
        setShowRightPanel(false);
      } else if (!nextCompact && wasCompact) {
        setShowLeftPanel(true);
        setShowRightPanel(true);
      }
      wasCompact = nextCompact;
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  const toggleLeftPanel = useCallback(() => {
    setZenMode(false);
    setShowLeftPanel((prev) => {
      const next = !prev;
      if (next && isCompactViewport) {
        setShowRightPanel(false);
      }
      return next;
    });
  }, [isCompactViewport]);

  const toggleRightPanel = useCallback(() => {
    setZenMode(false);
    setShowRightPanel((prev) => {
      const next = !prev;
      if (next && isCompactViewport) {
        setShowLeftPanel(false);
      }
      return next;
    });
  }, [isCompactViewport]);

  // Load & sync per-user character templates whenever signed-in profile changes
  const refreshUserTemplates = useCallback(async () => {
    setUserTemplates(characterTemplateManager.getCachedTemplates(authUser));
    if (!authUser || !authUser.emailVerified) return;
    setLoadingTemplates(true);
    try {
      const list = await characterTemplateManager.listTemplates(authUser);
      setUserTemplates(list);
    } catch (err) {
      console.error('[Templates] Failed to load profile templates:', err);
    } finally {
      setLoadingTemplates(false);
    }
  }, [authUser]);

  useEffect(() => {
    void refreshUserTemplates();
    const unsub = characterTemplateManager.subscribe(() => {
      setUserTemplates(characterTemplateManager.getCachedTemplates(authUser));
    });
    return unsub;
  }, [authUser, refreshUserTemplates]);

  // Push config changes to local storage AND live game world
  const onChangeConfigRef = useRef(onChangeConfig);
  onChangeConfigRef.current = onChangeConfig;

  const commitConfig = useCallback((updater: (prev: CharacterConfig) => CharacterConfig) => {
    setConfig((prev) => {
      const next: CharacterConfig = {
        ...updater(prev),
        updatedAt: new Date().toISOString(),
      };
      setUndoStack((u) => [...u.slice(-29), prev]);
      setRedoStack([]);
      saveActiveCharacter(next);
      onChangeConfigRef.current(next);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const previous = u[u.length - 1];
      setConfig((curr) => {
        setRedoStack((r) => [...r, curr]);
        saveActiveCharacter(previous);
        onChangeConfigRef.current(previous);
        return previous;
      });
      return u.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setConfig((curr) => {
        setUndoStack((u) => [...u, curr]);
        saveActiveCharacter(next);
        onChangeConfigRef.current(next);
        return next;
      });
      return r.slice(0, -1);
    });
  }, []);

  // Keyboard shortcuts (Ctrl+Z / Ctrl+Y)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo]);

  // Catalog asset helpers
  const findAsset = (id: string) => catalog.find((a) => a.id === id);

  const handleSelectBase = (baseId: string) => {
    commitConfig((prev) => ({
      ...prev,
      baseModel: baseId,
      ...(baseId === 'base_05' ? { headModel: 'anime' as const } : {}),
      ...(baseId === 'base_04'
        ? { skinColor: '#94A3B8' }
        : prev.baseModel === 'base_04'
          ? { skinColor: '#FFD1B3' }
          : {}),
    }));
  };

  const handleUpdateHeadModel = (
    headModel: 'default' | 'anime' | 'custom_glb',
    customHead?: CustomHeadGlbConfig,
  ) => {
    commitConfig((prev) => ({
      ...prev,
      headModel,
      ...(customHead ? { customHead } : {}),
    }));
  };

  const handleUpdateCustomHead = (patch: Partial<CustomHeadGlbConfig>) => {
    commitConfig((prev) => ({
      ...prev,
      headModel: 'custom_glb',
      customHead: {
        id: prev.customHead?.id || '',
        fileName: prev.customHead?.fileName || 'custom_head.glb',
        scale: prev.customHead?.scale ?? 1,
        offsetY: prev.customHead?.offsetY ?? 0,
        offsetZ: prev.customHead?.offsetZ ?? 0,
        rotY: prev.customHead?.rotY ?? 0,
        useSkinColor: prev.customHead?.useSkinColor ?? false,
        hideDefaultEars: prev.customHead?.hideDefaultEars ?? true,
        ...patch,
      },
    }));
  };

  const handleSelectClothing = (slot: 'headwear' | 'top' | 'bottom' | 'shoes', assetId: string) => {
    const asset = findAsset(assetId);
    commitConfig((prev) => ({
      ...prev,
      clothing: {
        ...prev.clothing,
        [slot]: {
          assetId,
          colors: asset ? { ...asset.defaultColors } : { ...prev.clothing[slot].colors },
          transform: { ...DEFAULT_TRANSFORM },
          ...(slot === 'top' && prev.clothing.top.shirtDecals
            ? { shirtDecals: prev.clothing.top.shirtDecals }
            : {}),
        },
      },
    }));
    setSelectedSlot(slot);
  };

  const handleSelectHair = (assetId: string) => {
    const asset = findAsset(assetId);
    commitConfig((prev) => ({
      ...prev,
      hair: {
        assetId,
        colors: prev.hair.colors || (asset ? { ...asset.defaultColors } : makeColors('#5C3A21', '#3E2723', '#8B5A2B')),
        transform: { ...DEFAULT_TRANSFORM },
        finish: prev.hair.finish ?? 'normal',
        ...(prev.hair.customGlb ? { customGlb: prev.hair.customGlb } : {}),
      },
    }));
    setSelectedSlot('hair');
  };

  const handleEquipCustomHairGlb = (
    customGlb: CustomHairGlbConfig,
    colors?: Partial<ColorConfig>,
    transform?: TransformConfig,
  ) => {
    commitConfig((prev) => ({
      ...prev,
      hair: {
        assetId: 'hair_custom_glb',
        colors: { ...prev.hair.colors, ...(colors || {}) },
        transform: transform ? { ...transform } : { ...prev.hair.transform },
        finish: customGlb.finish ?? prev.hair.finish ?? 'normal',
        customGlb,
      },
    }));
    setSelectedSlot('hair');
  };

  const handleUpdateCustomHairGlb = (patch: Partial<CustomHairGlbConfig>) => {
    commitConfig((prev) => {
      const nextGlb: CustomHairGlbConfig = {
        id: prev.hair.customGlb?.id || '',
        fileName: prev.hair.customGlb?.fileName || 'custom_hair.glb',
        colorMode: prev.hair.customGlb?.colorMode ?? 'solid',
        finish: prev.hair.customGlb?.finish ?? 'normal',
        ...patch,
      };
      return {
        ...prev,
        hair: {
          ...prev.hair,
          assetId: 'hair_custom_glb',
          finish: nextGlb.finish,
          customGlb: nextGlb,
        },
      };
    });
    setSelectedSlot('hair');
  };

  const handleUpdateHairStyle = (patch: { finish?: HairFinishType; customGlb?: CustomHairGlbConfig }) => {
    commitConfig((prev) => ({
      ...prev,
      hair: {
        ...prev.hair,
        ...(patch.finish !== undefined ? { finish: patch.finish } : {}),
        ...(patch.customGlb !== undefined ? { customGlb: patch.customGlb } : {}),
      },
    }));
  };

  const handleToggleAccessory = (assetId: string) => {
    commitConfig((prev) => {
      const exists = prev.accessories.includes(assetId);
      if (exists) {
        return {
          ...prev,
          accessories: prev.accessories.filter((id) => id !== assetId),
        };
      }
      const asset = findAsset(assetId);
      const existingCustom = prev.accessoryCustomizations[assetId];
      return {
        ...prev,
        accessories: [...prev.accessories, assetId],
        accessoryCustomizations: {
          ...prev.accessoryCustomizations,
          [assetId]: existingCustom || {
            colors: asset ? { ...asset.defaultColors } : makeColors('#3B82F6', '#1D4ED8', '#FBBF24'),
            transform: { ...DEFAULT_TRANSFORM },
          },
        },
      };
    });
    setSelectedSlot(`acc:${assetId}`);
  };

  const handleToggleSpecial = (assetId: string) => {
    commitConfig((prev) => {
      const exists = prev.specialItems.includes(assetId);
      if (exists) {
        return {
          ...prev,
          specialItems: prev.specialItems.filter((id) => id !== assetId),
        };
      }
      const asset = findAsset(assetId);
      const existingCustom = prev.specialCustomizations?.[assetId];
      return {
        ...prev,
        specialItems: [...prev.specialItems, assetId],
        specialCustomizations: {
          ...(prev.specialCustomizations || {}),
          [assetId]: existingCustom || {
            colors: asset ? { ...asset.defaultColors } : makeColors('#F59E0B', '#D97706', '#FEF08A'),
            transform: { ...DEFAULT_TRANSFORM },
          },
        },
      };
    });
    setSelectedSlot(`sp:${assetId}`);
  };

  const handleSelectSignature = (assetId: string) => {
    const asset = findAsset(assetId);
    commitConfig((prev) => ({
      ...prev,
      signature: {
        assetId,
        colors: asset ? { ...asset.defaultColors } : makeColors('#EF4444', '#F8FAFC', '#FBBF24'),
        transform: { ...DEFAULT_TRANSFORM },
      },
    }));
    setSelectedSlot('signature');
  };

  const handleSetEmotion = (emotionId: EmotionId) => {
    const preset = EMOTION_PRESETS.find((e) => e.id === emotionId);
    if (!preset) return;
    commitConfig((prev) => ({
      ...prev,
      face: {
        ...prev.face,
        blushIntensity: preset.blush,
        emotion: emotionId,
      },
    }));
  };

  const handleUpdateFace = (patch: Partial<CharacterConfig['face']>) => {
    commitConfig((prev) => ({
      ...prev,
      face: { ...prev.face, ...patch },
    }));
  };

  const handleUpdateSlotColors = (slot: string, colors: ColorConfig) => {
    commitConfig((prev) => {
      if (slot === 'hair') return { ...prev, hair: { ...prev.hair, colors } };
      if (slot === 'signature') {
        return { ...prev, signature: { ...prev.signature, colors } };
      }
      if (slot.startsWith('acc:')) {
        const id = slot.slice(4);
        const existing = prev.accessoryCustomizations[id] || {
          colors,
          transform: { ...DEFAULT_TRANSFORM },
        };
        return {
          ...prev,
          accessoryCustomizations: {
            ...prev.accessoryCustomizations,
            [id]: { ...existing, colors },
          },
        };
      }
      if (slot.startsWith('sp:')) {
        const id = slot.slice(3);
        const existing = prev.specialCustomizations?.[id] || {
          colors,
          transform: { ...DEFAULT_TRANSFORM },
        };
        return {
          ...prev,
          specialCustomizations: {
            ...(prev.specialCustomizations || {}),
            [id]: { ...existing, colors },
          },
        };
      }
      if (slot === 'headwear' || slot === 'top' || slot === 'bottom' || slot === 'shoes') {
        return {
          ...prev,
          clothing: {
            ...prev.clothing,
            [slot]: { ...prev.clothing[slot], colors },
          },
        };
      }
      return prev;
    });
  };

  const handleUpdateSlotTransform = (slot: string, transform: TransformConfig) => {
    commitConfig((prev) => {
      if (slot === 'hair') return { ...prev, hair: { ...prev.hair, transform } };
      if (slot === 'signature') {
        return { ...prev, signature: { ...prev.signature, transform } };
      }
      if (slot.startsWith('acc:')) {
        const id = slot.slice(4);
        const asset = findAsset(id);
        const existing = prev.accessoryCustomizations[id] || {
          colors: asset ? { ...asset.defaultColors } : makeColors('#3B82F6', '#1D4ED8', '#FBBF24'),
          transform,
        };
        return {
          ...prev,
          accessoryCustomizations: {
            ...prev.accessoryCustomizations,
            [id]: { ...existing, transform },
          },
        };
      }
      if (slot.startsWith('sp:')) {
        const id = slot.slice(3);
        const asset = findAsset(id);
        const existing = prev.specialCustomizations?.[id] || {
          colors: asset ? { ...asset.defaultColors } : makeColors('#F59E0B', '#D97706', '#FEF08A'),
          transform,
        };
        return {
          ...prev,
          specialCustomizations: {
            ...(prev.specialCustomizations || {}),
            [id]: { ...existing, transform },
          },
        };
      }
      if (slot === 'headwear' || slot === 'top' || slot === 'bottom' || slot === 'shoes') {
        return {
          ...prev,
          clothing: {
            ...prev.clothing,
            [slot]: { ...prev.clothing[slot], transform },
          },
        };
      }
      return prev;
    });
  };

  const handleUpdateProportions = (patch: Partial<BodyProportionsConfig>) => {
    commitConfig((prev) => ({
      ...prev,
      proportions: {
        ...DEFAULT_BODY_PROPORTIONS,
        ...(prev.proportions || {}),
        ...patch,
      },
    }));
  };

  const handleResetProportions = () => {
    commitConfig((prev) => ({
      ...prev,
      proportions: { ...DEFAULT_BODY_PROPORTIONS },
    }));
    showToast('Body proportions reset to default.');
  };

  const handleUpdateShirtDecals = (shirtDecals: ShirtDecalsConfig) => {
    commitConfig((prev) => ({
      ...prev,
      clothing: {
        ...prev.clothing,
        top: {
          ...prev.clothing.top,
          shirtDecals,
        },
      },
    }));
  };

  const handleSelectPlainTee = () => {
    handleSelectClothing('top', 'top_plain_tee');
    showToast('Switched to Plain Tee for front & back design');
  };

  const handleRandomize = () => {
    const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const byCat = (cat: ModularAsset['category']) => catalog.filter((a) => a.category === cat);

    const base = pick(byCat('base'));
    const headwear = pick(byCat('headwear'));
    const hair = pick(byCat('hair'));
    const top = pick(byCat('top'));
    const bottom = pick(byCat('bottom'));
    const shoes = pick(byCat('footwear'));
    const accPool = byCat('accessories');
    const chosenAccIds = [pick(accPool).id];
    if (Math.random() > 0.45) {
      const second = pick(accPool).id;
      if (second !== chosenAccIds[0]) chosenAccIds.push(second);
    }
    const special = Math.random() > 0.5 ? [pick(byCat('companions')).id] : [];
    const sig = pick(byCat('signature'));
    const emo = pick(EMOTION_PRESETS);

    const skinPalette = base.id === 'base_04'
      ? ['#94A3B8', '#CBD5E1', '#60A5FA']
      : COLOR_PALETTES.skinTones;
    const hairPrimary = pick(COLOR_PALETTES.hairTones);
    const outfitPrimary = pick(COLOR_PALETTES.studio);
    const outfitAccent = pick(COLOR_PALETTES.studio);
    const eyeColors = ['#1E293B', '#36231B', '#1D4ED8', '#047857', '#7C3AED', '#B45309'];

    const accCustoms: CharacterConfig['accessoryCustomizations'] = {};
    for (const accId of chosenAccIds) {
      const a = findAsset(accId);
      accCustoms[accId] = {
        colors: a ? { ...a.defaultColors } : makeColors('#3B82F6', '#1D4ED8', '#FBBF24'),
        transform: { ...DEFAULT_TRANSFORM },
      };
    }

    commitConfig((prev) => ({
      ...prev,
      baseModel: base.id,
      skinColor: pick(skinPalette),
      face: {
        ...prev.face,
        eyes: emo.eyes,
        eyebrows: emo.eyebrows,
        mouth: emo.mouth,
        blushIntensity: emo.blush,
        emotion: emo.id,
        eyeColor: pick(eyeColors),
      },
      hair: {
        assetId: hair.id,
        colors: makeColors(hairPrimary, hairPrimary, outfitAccent),
        transform: { ...DEFAULT_TRANSFORM },
      },
      clothing: {
        headwear: {
          assetId: headwear.id,
          colors: { ...headwear.defaultColors, primary: outfitPrimary, accent: outfitAccent },
          transform: { ...DEFAULT_TRANSFORM },
        },
        top: {
          assetId: top.id,
          colors: { ...top.defaultColors, primary: outfitPrimary, accent: outfitAccent },
          transform: { ...DEFAULT_TRANSFORM },
        },
        bottom: {
          assetId: bottom.id,
          colors: { ...bottom.defaultColors },
          transform: { ...DEFAULT_TRANSFORM },
        },
        shoes: {
          assetId: shoes.id,
          colors: { ...shoes.defaultColors, primary: outfitPrimary },
          transform: { ...DEFAULT_TRANSFORM },
        },
      },
      accessories: chosenAccIds,
      accessoryCustomizations: accCustoms,
      specialItems: special,
      specialCustomizations: {},
      signature: {
        assetId: sig.id,
        colors: { ...sig.defaultColors },
        transform: { ...DEFAULT_TRANSFORM },
      },
    }));
    showToast('Randomized character look!');
  };

  const handleReset = () => {
    commitConfig(() => cloneConfig(DEFAULT_CHARACTER_CONFIG));
    setActiveAnimation('idle');
    showToast('Reset to default Kobi Explorer.');
  };

  const handleQuickTint = (primaryHex: string, accentHex: string) => {
    commitConfig((prev) => ({
      ...prev,
      clothing: {
        ...prev.clothing,
        headwear: {
          ...prev.clothing.headwear,
          colors: { ...prev.clothing.headwear.colors, primary: primaryHex, accent: accentHex },
        },
        top: {
          ...prev.clothing.top,
          colors: { ...prev.clothing.top.colors, primary: primaryHex, accent: accentHex },
        },
        shoes: {
          ...prev.clothing.shoes,
          colors: { ...prev.clothing.shoes.colors, primary: primaryHex, accent: accentHex },
        },
      },
    }));
    showToast('Applied quick outfit palette!');
  };

  const handleRemoveHat = () => {
    handleSelectClothing('headwear', 'hat_none');
    showToast('Topi dilepas (None)');
  };

  const handleOpenHatEditor = () => {
    setViewMode('creator');
    setActiveTab('headwear');
    setSelectedSlot('headwear');
    setZenMode(false);
  };

  // Per-user profile template save/load handlers
  const handleSaveCurrent = async (name: string) => {
    const cleanName = name.trim() || 'Karakter Saya';
    setSavingTemplate(true);
    try {
      const saved = await characterTemplateManager.saveTemplate(authUser, config, cleanName);
      setUserTemplates((prev) => [saved, ...prev.filter((t) => t.templateId !== saved.templateId)]);
      commitConfig((prev) => ({ ...prev, name: cleanName }));
      showToast(
        authUser?.emailVerified
          ? `Template "${cleanName}" tersimpan ke profil Cloud Anda!`
          : `Template "${cleanName}" tersimpan ke profil lokal.`,
      );
    } catch (err) {
      console.error('[Templates] Save failed:', err);
      showToast('Gagal menyimpan template ke profil.');
      throw err;
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDuplicate = async (id: string) => {
    const found = userTemplates.find((t) => t.templateId === id);
    if (!found) return;
    setSavingTemplate(true);
    try {
      const dup = await characterTemplateManager.duplicateTemplate(authUser, found);
      setUserTemplates((prev) => [dup, ...prev.filter((t) => t.templateId !== dup.templateId)]);
      showToast(`Template "${dup.name}" dibuat.`);
    } catch (err) {
      console.error('[Templates] Duplicate failed:', err);
      showToast('Gagal menduplikat template.');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleRename = async (id: string, nextName: string) => {
    const found = userTemplates.find((t) => t.templateId === id);
    if (!found) return;
    setSavingTemplate(true);
    try {
      const updated = await characterTemplateManager.renameTemplate(authUser, found, nextName);
      setUserTemplates((prev) => prev.map((t) => (t.templateId === id ? updated : t)));
      showToast(`Nama template diubah menjadi "${updated.name}".`);
    } catch (err) {
      console.error('[Templates] Rename failed:', err);
      showToast('Gagal mengubah nama template.');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDelete = async (id: string) => {
    setSavingTemplate(true);
    try {
      await characterTemplateManager.deleteTemplate(authUser, id);
      setUserTemplates((prev) => prev.filter((t) => t.templateId !== id));
      showToast('Template dihapus dari profil.');
    } catch (err) {
      console.error('[Templates] Delete failed:', err);
      showToast('Gagal menghapus template.');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleUpdateCatalog = (next: ModularAsset[]) => {
    setCatalog(next);
    saveAssetOverrides(next);
  };

  const handleTurnaround = async () => {
    const img = await viewportRef.current?.captureTurnaroundSheet();
    if (img) setTurnaroundImg(img);
    else showToast('Viewport is not ready yet.');
  };

  const handleExportPng = () => {
    const dataUrl = viewportRef.current?.capturePng();
    if (dataUrl) {
      downloadDataUrl(
        dataUrl,
        `${(config.name || 'character').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.png`,
      );
      showToast('Exported PNG render!');
    }
  };

  const handleExportGlb = async () => {
    try {
      const safe = (config.name || 'character').toLowerCase().replace(/[^a-z0-9]+/g, '_');
      await viewportRef.current?.exportGlb(`${safe}.glb`);
      showToast(`Exported ${safe}.glb!`);
    } catch {
      showToast('Failed to export GLB.');
    }
  };

  const handleApplyAndReturn = () => {
    saveActiveCharacter(config);
    onChangeConfig(cloneConfig(config));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 h-screen w-screen flex flex-col bg-slate-50 text-slate-900 overflow-hidden select-auto touch-auto"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') e.stopPropagation();
      }}
    >
      {/* TOP BAR */}
      <header className="h-14 bg-white border-b border-slate-200 px-3 sm:px-4 flex items-center justify-between gap-2 shrink-0 z-20">
        {/* Brand + Return to Game */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={handleApplyAndReturn}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 shadow-sm cursor-pointer shrink-0 transition-colors"
            title="Simpan karakter dan kembali bermain"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Kembali ke Game</span>
            <span className="sm:hidden">Game</span>
          </button>

          <div className="w-8 h-8 rounded-xl bg-blue-600 flex items-center justify-center shadow-sm shrink-0">
            <svg viewBox="0 0 24 24" className="w-4 h-4 text-white" fill="currentColor">
              <rect x="4" y="4" width="16" height="12" rx="4" />
              <circle cx="9.5" cy="10" r="1.4" fill="#1E3A8A" />
              <circle cx="14.5" cy="10" r="1.4" fill="#1E3A8A" />
              <rect x="7" y="17" width="10" height="4" rx="2" opacity="0.85" />
            </svg>
          </div>
          <div className="min-w-0 hidden md:block">
            <div className="font-display text-sm font-bold text-slate-900 leading-tight truncate">
              KobiCraft 3D
            </div>
            <div className="text-[11px] text-slate-500 leading-tight truncate">
              Character Studio
            </div>
          </div>
        </div>

        {/* Center Mode Switcher */}
        <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0">
          <button
            onClick={() => setViewMode('sheet')}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              viewMode === 'sheet'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Studio Sheet</span>
            <span className="sm:hidden">Sheet</span>
          </button>
          <button
            onClick={() => setViewMode('creator')}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              viewMode === 'creator'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Creator
          </button>
          <button
            onClick={() => setViewMode('sandbox')}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              viewMode === 'sandbox'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Town Sandbox</span>
            <span className="sm:hidden">Sandbox</span>
          </button>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden xl:flex items-center gap-0.5 mr-1">
            <button
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Undo (Ctrl+Z)"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo (Ctrl+Y)"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={() => setShowAssetEditor(true)}
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 cursor-pointer"
          >
            <Package className="w-3.5 h-3.5" />
            Asset Editor
          </button>

          <button
            onClick={handleTurnaround}
            title="Render 4-angle Turnaround Sheet"
            className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 cursor-pointer"
          >
            <Grid2x2 className="w-3.5 h-3.5" />
            Turnaround
          </button>

          <button
            onClick={() => setShowLibrary(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Library</span>
          </button>

          <button
            onClick={handleExportGlb}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 shadow-xs cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export GLB</span>
          </button>
        </div>
      </header>

      {/* MAIN WORKSPACE */}
      {viewMode === 'sheet' ? (
        <StudioSheetView
          config={config}
          catalog={catalog}
          activeAnimation={activeAnimation}
          background={background}
          stats={stats}
          viewportRef={viewportRef}
          onSelectAnimation={setActiveAnimation}
          onSetEmotion={handleSetEmotion}
          onLoadPreset={(preset) => {
            commitConfig(() => cloneConfig(preset));
            showToast(`Loaded "${preset.name}"!`);
          }}
          onQuickTint={handleQuickTint}
          onRandomize={handleRandomize}
          onReset={handleReset}
          onOpenCreator={() => setViewMode('creator')}
          onOpenHatEditor={handleOpenHatEditor}
          onRemoveHat={handleRemoveHat}
          onOpenSandbox={() => setViewMode('sandbox')}
          onStatsChange={setStats}
        />
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          {/* Left Panel (no blur or dark backdrop behind so live 3D character preview stays crisp & interactive) */}
          {viewMode === 'creator' && !zenMode && showLeftPanel && (
            <div
              className={
                isOverlaySidebar
                  ? 'absolute inset-y-0 left-0 z-30 flex flex-col w-[min(17.5rem,64vw)] bg-white shadow-2xl'
                  : 'h-full shrink-0 flex flex-col'
              }
            >
              {isCompactViewport && (
                <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 bg-slate-50 shrink-0">
                  <span className="text-xs font-bold text-slate-800">Katalog Karakter</span>
                  <button
                    onClick={() => setShowLeftPanel(false)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                    aria-label="Sembunyikan sidebar kiri"
                  >
                    <X className="w-3.5 h-3.5" />
                    Tutup
                  </button>
                </div>
              )}
              <div className="flex-1 min-h-0 flex">
                <LeftCatalogPanel
                  activeTab={activeTab}
                  onTabChange={setActiveTab}
                  catalog={catalog}
                  config={config}
                  selectedSlotForInspect={selectedSlot}
                  onSelectSlotForInspect={setSelectedSlot}
                  onSelectBase={handleSelectBase}
                  onSelectClothing={handleSelectClothing}
                  onSelectHair={handleSelectHair}
                  onToggleAccessory={handleToggleAccessory}
                  onToggleSpecial={handleToggleSpecial}
                  onSelectSignature={handleSelectSignature}
                  onSetEmotion={handleSetEmotion}
                  onUpdateFacePart={handleUpdateFace}
                  onUpdateHeadModel={handleUpdateHeadModel}
                  onUpdateCustomHead={handleUpdateCustomHead}
                  onUpdateProportions={handleUpdateProportions}
                  onEquipCustomHairGlb={handleEquipCustomHairGlb}
                  onUpdateCustomHairGlb={handleUpdateCustomHairGlb}
                  onUpdateHairColors={(colors) => handleUpdateSlotColors('hair', colors)}
                  onUpdateHairTransform={(transform) => handleUpdateSlotTransform('hair', transform)}
                  presets={[...userTemplates.map((t) => t.config), ...CHARACTER_PRESETS]}
                  onLoadPreset={(preset) => {
                    commitConfig(() => cloneConfig(preset));
                    showToast(`Memuat karakter "${preset.name}"!`);
                  }}
                />
              </div>
            </div>
          )}

          {/* Center 3D Viewport */}
          <main className="flex-1 relative min-w-0 bg-slate-100">
            <Viewport3D
              ref={viewportRef}
              config={config}
              catalog={catalog}
              activeAnimation={activeAnimation}
              background={background}
              sandboxMode={viewMode === 'sandbox'}
              overlaySide={
                viewMode === 'creator' && !zenMode && isOverlaySidebar
                  ? showLeftPanel
                    ? 'left'
                    : showRightPanel
                      ? 'right'
                      : null
                  : null
              }
              onStatsChange={setStats}
              onSandboxStateChange={setSandboxInfo}
            />

            {/* Left & Right Sidebar Show/Hide Edge Controls */}
            {viewMode === 'creator' && (
              <>
                <button
                  onClick={toggleLeftPanel}
                  title={showLeftPanel && !zenMode ? 'Sembunyikan Katalog' : 'Tampilkan Katalog'}
                  className={`absolute left-2 top-1/2 -translate-y-1/2 z-10 pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-bold rounded-xl border shadow-md backdrop-blur-xs cursor-pointer transition-colors ${
                    showLeftPanel && !zenMode
                      ? 'bg-blue-600 text-white border-blue-500 hover:bg-blue-700'
                      : 'bg-white/92 text-slate-800 border-slate-200 hover:bg-blue-50 hover:text-blue-700'
                  }`}
                >
                  {showLeftPanel && !zenMode ? (
                    <PanelLeftClose className="w-4 h-4 shrink-0" />
                  ) : (
                    <PanelLeftOpen className="w-4 h-4 shrink-0" />
                  )}
                  <span className={showLeftPanel && !zenMode ? 'hidden sm:inline' : 'inline'}>
                    Katalog
                  </span>
                </button>

                <button
                  onClick={toggleRightPanel}
                  title={showRightPanel && !zenMode ? 'Sembunyikan Inspektor' : 'Tampilkan Inspektor'}
                  className={`absolute right-2 top-1/2 -translate-y-1/2 z-10 pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-bold rounded-xl border shadow-md backdrop-blur-xs cursor-pointer transition-colors ${
                    showRightPanel && !zenMode
                      ? 'bg-blue-600 text-white border-blue-500 hover:bg-blue-700'
                      : 'bg-white/92 text-slate-800 border-slate-200 hover:bg-blue-50 hover:text-blue-700'
                  }`}
                >
                  <span className={showRightPanel && !zenMode ? 'hidden sm:inline' : 'inline'}>
                    Style
                  </span>
                  {showRightPanel && !zenMode ? (
                    <PanelRightClose className="w-4 h-4 shrink-0" />
                  ) : (
                    <PanelRightOpen className="w-4 h-4 shrink-0" />
                  )}
                </button>
              </>
            )}

            {/* Top-Left Floating Character Name + Quick Randomize/Reset */}
            <div className="absolute top-2.5 sm:top-3 left-2.5 sm:left-3 flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
              <div className="bg-white/90 backdrop-blur-xs border border-slate-200 rounded-xl px-2.5 sm:px-3 py-1.5 shadow-xs flex items-center gap-1.5 sm:gap-2">
                <input
                  type="text"
                  value={config.name}
                  onChange={(e) => commitConfig((prev) => ({ ...prev, name: e.target.value }))}
                  className="text-xs font-bold text-slate-900 bg-transparent outline-none w-24 sm:w-40"
                  aria-label="Character Name"
                />
                <span className="hidden sm:inline-flex text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md items-center gap-1">
                  <Check className="w-3 h-3" />
                  Live
                </span>
              </div>

              {viewMode === 'creator' && (
                <>
                  <button
                    onClick={handleRandomize}
                    title="Randomize Character"
                    className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 text-xs font-semibold bg-white/90 backdrop-blur-xs border border-slate-200 text-slate-700 rounded-xl hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 shadow-xs cursor-pointer"
                  >
                    <Dices className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Random</span>
                  </button>
                  <button
                    onClick={handleReset}
                    title="Reset to Default"
                    className="p-1.5 bg-white/90 backdrop-blur-xs border border-slate-200 text-slate-600 rounded-xl hover:bg-slate-100 shadow-xs cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>

            {/* Top-Right Floating Camera & Background Controls */}
            {viewMode === 'creator' && (
              <div className="absolute top-13 sm:top-3 right-2.5 sm:right-3 flex flex-col items-end gap-1.5 pointer-events-auto">
                <div className="bg-white/90 backdrop-blur-xs border border-slate-200 rounded-xl p-1 shadow-xs flex items-center gap-0.5">
                  <Camera className="w-3.5 h-3.5 text-slate-400 mx-1 sm:mx-1.5" />
                  {CAMERA_BUTTONS.map((cam) => (
                    <button
                      key={cam.id}
                      onClick={() => viewportRef.current?.setCameraPreset(cam.id)}
                      className="px-1.5 sm:px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 rounded-lg cursor-pointer"
                    >
                      {cam.label}
                    </button>
                  ))}
                  <div className="w-px h-4 bg-slate-200 mx-0.5" />
                  <button
                    onClick={() => viewportRef.current?.zoomBy(0.84)}
                    title="Zoom In"
                    className="p-1 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => viewportRef.current?.zoomBy(1.18)}
                    title="Zoom Out"
                    className="p-1 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="bg-white/90 backdrop-blur-xs border border-slate-200 rounded-xl p-1 shadow-xs flex items-center gap-0.5">
                  {BACKGROUNDS.map((bg) => (
                    <button
                      key={bg.id}
                      onClick={() => setBackground(bg.id)}
                      className={`px-1.5 sm:px-2 py-0.5 text-[11px] font-medium rounded-lg cursor-pointer ${
                        background === bg.id
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {bg.label}
                    </button>
                  ))}
                  <button
                    onClick={handleExportPng}
                    title="Download PNG Snapshot"
                    className="p-1 ml-0.5 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Sandbox HUD Controls */}
            {viewMode === 'sandbox' && (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-none">
                {sandboxInfo.nearbyProp && (
                  <div className="bg-blue-600 text-white px-4 py-1.5 rounded-xl text-xs font-bold shadow-md animate-bounce">
                    {sandboxInfo.nearbyProp}
                  </div>
                )}
                <div className="bg-white/92 backdrop-blur-xs border border-slate-200 rounded-2xl px-4 py-2.5 shadow-sm flex items-center gap-4 text-xs text-slate-700">
                  <div>
                    <span className="font-bold text-slate-900">WASD / Arrows</span> Move
                  </div>
                  <div>
                    <span className="font-bold text-slate-900">Shift</span> Run
                  </div>
                  <div>
                    <span className="font-bold text-slate-900">Space</span> Jump
                  </div>
                  <div>
                    <span className="font-bold text-slate-900">E</span> Interact
                  </div>
                  <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-md font-semibold capitalize">
                    {sandboxInfo.actionLabel}
                  </span>
                </div>
              </div>
            )}

            {/* Bottom-Left Subtle Performance Badge */}
            <div className="absolute bottom-3 left-3 bg-white/85 backdrop-blur-xs border border-slate-200 rounded-lg px-2.5 py-1 text-[11px] text-slate-600 tabular-nums flex items-center gap-2.5 pointer-events-none">
              <span>{stats.triangles.toLocaleString()} tris</span>
              <span className="text-slate-300">|</span>
              <span>{stats.materials} mats</span>
              <span className="text-slate-300">|</span>
              <span className="font-semibold text-emerald-700">{stats.activeParts} parts</span>
            </div>
          </main>

          {/* Right Panel (no blur or dark backdrop behind so live 3D character preview stays crisp & interactive) */}
          {viewMode === 'creator' && !zenMode && showRightPanel && (
            <div
              className={
                isOverlaySidebar
                  ? 'absolute inset-y-0 right-0 z-30 flex flex-col w-[min(17.5rem,64vw)] bg-white shadow-2xl'
                  : 'h-full shrink-0 flex flex-col'
              }
            >
              {isCompactViewport && (
                <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 bg-slate-50 shrink-0">
                  <span className="text-xs font-bold text-slate-800">Inspektor & Warna</span>
                  <button
                    onClick={() => setShowRightPanel(false)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                    aria-label="Sembunyikan sidebar kanan"
                  >
                    <X className="w-3.5 h-3.5" />
                    Tutup
                  </button>
                </div>
              )}
              <div className="flex-1 min-h-0 flex">
                <RightInspectorPanel
                  config={config}
                  catalog={catalog}
                  selectedSlot={selectedSlot}
                  onSelectSlot={setSelectedSlot}
                  onUpdateSlotColors={handleUpdateSlotColors}
                  onUpdateSlotTransform={handleUpdateSlotTransform}
                  onUpdateHairStyle={handleUpdateHairStyle}
                  onUpdateProportions={handleUpdateProportions}
                  onResetProportions={handleResetProportions}
                  onUpdateSkinColor={(hex) => commitConfig((prev) => ({ ...prev, skinColor: hex }))}
                  onUpdateHeadModel={handleUpdateHeadModel}
                  onUpdateCustomHead={handleUpdateCustomHead}
                  onUpdateFaceConfig={handleUpdateFace}
                  onUpdateShirtDecals={handleUpdateShirtDecals}
                  onSelectPlainTee={handleSelectPlainTee}
                  onUpdatePersonality={(p: PersonalityId) =>
                    commitConfig((prev) => ({ ...prev, personality: p }))
                  }
                  onUpdateMood={(m: MoodId) => commitConfig((prev) => ({ ...prev, mood: m }))}
                  onQuickSave={() => handleSaveCurrent(config.name)}
                  onRemoveHat={handleRemoveHat}
                  onOpenHatCatalog={handleOpenHatEditor}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* BOTTOM DOCK (Creator Mode) */}
      {viewMode === 'creator' && (
        <BottomStudioDock
          activeTab={activeTab}
          onSelectTab={(tab) => {
            setActiveTab(tab);
            setZenMode(false);
            setShowLeftPanel(true);
            if (isCompactViewport) {
              setShowRightPanel(false);
            }
          }}
          activeAnimation={activeAnimation}
          onSelectAnimation={setActiveAnimation}
          showAnimationStrip={showAnimationStrip}
          onToggleAnimationStrip={() => setShowAnimationStrip((s) => !s)}
          zenMode={zenMode}
          onToggleZenMode={() => setZenMode((z) => !z)}
        />
      )}

      {/* MODALS */}
      {showAssetEditor && (
        <AssetEditorView
          catalog={catalog}
          onUpdateCatalog={handleUpdateCatalog}
          onCaptureThumbnail={() => viewportRef.current?.capturePng() || null}
          onExportGlb={handleExportGlb}
          onExportPng={handleExportPng}
          onClose={() => setShowAssetEditor(false)}
        />
      )}

      {showLibrary && (
        <SaveLoadModal
          currentConfig={config}
          savedCharacters={userTemplates.map((t) => t.config)}
          builtInPresets={CHARACTER_PRESETS}
          isCloudProfile={Boolean(authUser?.emailVerified)}
          profileLabel={authUser?.displayName || authUser?.email || undefined}
          loadingTemplates={loadingTemplates}
          savingBusy={savingTemplate}
          onSaveCurrent={handleSaveCurrent}
          onLoadCharacter={(loaded) => {
            commitConfig(() => cloneConfig(loaded));
            setShowLibrary(false);
            showToast(`Memuat template "${loaded.name}"!`);
          }}
          onDuplicateCharacter={handleDuplicate}
          onRenameCharacter={handleRename}
          onDeleteCharacter={handleDelete}
          onImportCharacter={(imported) => {
            commitConfig(() => cloneConfig(imported));
            setShowLibrary(false);
            showToast(`Impor karakter "${imported.name}"!`);
          }}
          onClose={() => setShowLibrary(false)}
        />
      )}

      {turnaroundImg && (
        <TurnaroundModal
          imageDataUrl={turnaroundImg}
          characterName={config.name}
          onClose={() => setTurnaroundImg(null)}
        />
      )}

      {/* TOAST */}
      {toast && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2 rounded-xl text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
