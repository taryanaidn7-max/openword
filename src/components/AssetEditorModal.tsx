import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  FileJson,
  FolderPlus,
  Image as ImageIcon,
  Package,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  DEFAULT_TRANSFORM,
  makeColors,
} from '@/src/assets/characters/catalog';
import { getAssetThumbnailSvg } from '@/src/assets/characters/thumbnails';
import {
  AssetCategory,
  AttachSlot,
  ModularAsset,
  Rarity,
} from '@/src/types/character';

interface AssetEditorViewProps {
  catalog: ModularAsset[];
  onUpdateCatalog: (next: ModularAsset[]) => void;
  onCaptureThumbnail: () => string | null;
  onExportGlb: () => Promise<void>;
  onExportPng: () => void;
  onClose: () => void;
}

const CATEGORIES: AssetCategory[] = [
  'base',
  'headwear',
  'hair',
  'top',
  'bottom',
  'footwear',
  'accessories',
  'companions',
  'signature',
];

const SLOTS: AttachSlot[] = [
  'root',
  'head_top',
  'hair_mount',
  'head_face',
  'head_ears',
  'torso',
  'torso_back',
  'torso_chest',
  'neck',
  'legs',
  'feet',
  'wrist_right',
  'hands',
  'companion_orbit',
  'ground_fx',
];

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15MB cap

export const AssetEditorView: React.FC<AssetEditorViewProps> = ({
  catalog,
  onUpdateCatalog,
  onCaptureThumbnail,
  onExportGlb,
  onExportPng,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState<string>(catalog[0]?.id || '');
  const [catFilter, setCatFilter] = useState<AssetCategory | 'all'>('all');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const glbInputRef = useRef<HTMLInputElement>(null);
  const pngInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    return catalog.filter((a) => (catFilter === 'all' ? true : a.category === catFilter));
  }, [catalog, catFilter]);

  const selected = useMemo(
    () => catalog.find((a) => a.id === selectedId) || filtered[0] || null,
    [catalog, selectedId, filtered],
  );

  const updateSelected = (patch: Partial<ModularAsset>) => {
    if (!selected) return;
    const next = catalog.map((a) => (a.id === selected.id ? { ...a, ...patch } : a));
    onUpdateCatalog(next);
  };

  const handleAddNewAsset = () => {
    const id = `custom_asset_${Date.now().toString(36)}`;
    const newAsset: ModularAsset = {
      id,
      name: 'New Modular Accessory',
      category: 'accessories',
      assetPath: `/assets/characters/accessories/${id}.json`,
      modelKind: 'acc_pin',
      slot: 'torso_chest',
      defaultColors: makeColors('#3B82F6', '#FFFFFF', '#FBBF24'),
      material: { roughness: 0.45, metalness: 0.15 },
      size: [0.25, 0.25, 0.25],
      offset: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      unlocked: true,
      rarity: 'Rare',
      version: '1.0.0',
      polyEstimate: 120,
      description: 'Custom modular asset created in Asset Editor.',
      isCustom: true,
    };
    onUpdateCatalog([newAsset, ...catalog]);
    setSelectedId(id);
    setStatusMsg({ type: 'ok', text: `Created modular asset "${newAsset.name}".` });
  };

  const handleDeleteSelected = () => {
    if (!selected) return;
    if (!selected.isCustom) {
      setStatusMsg({ type: 'err', text: 'Core built-in assets cannot be deleted (create or import custom assets to delete).' });
      return;
    }
    const next = catalog.filter((a) => a.id !== selected.id);
    onUpdateCatalog(next);
    setSelectedId(next[0]?.id || '');
    setStatusMsg({ type: 'ok', text: `Deleted "${selected.name}".` });
  };

  // Validated GLB / glTF Import
  const handleImportGlb = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'glb' && ext !== 'gltf') {
      setStatusMsg({ type: 'err', text: 'Invalid model format. Only .glb or .gltf files are allowed.' });
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setStatusMsg({ type: 'err', text: 'File exceeds 15 MB limit for lightweight game performance.' });
      return;
    }

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = reject;
        r.readAsDataURL(file);
      });

      const loader = new GLTFLoader();
      const gltf = await new Promise<{ scene: { traverse: (fn: (o: unknown) => void) => void } }>((resolve, reject) => {
        loader.load(dataUrl, resolve, undefined, reject);
      });

      let meshCount = 0;
      let triCount = 0;
      gltf.scene.traverse((obj: unknown) => {
        const m = obj as { isMesh?: boolean; geometry?: { index?: { count: number }; attributes?: { position?: { count: number } } } };
        if (m.isMesh && m.geometry) {
          meshCount++;
          if (m.geometry.index) triCount += m.geometry.index.count / 3;
          else if (m.geometry.attributes?.position) triCount += m.geometry.attributes.position.count / 3;
        }
      });

      if (meshCount === 0) {
        setStatusMsg({ type: 'err', text: 'GLTF validation failed: model contains zero meshes.' });
        return;
      }

      const id = `glb_${Date.now().toString(36)}`;
      const cleanName = file.name.replace(/\.(glb|gltf)$/i, '');
      const imported: ModularAsset = {
        id,
        name: cleanName,
        category: catFilter === 'all' ? 'accessories' : catFilter,
        assetPath: `/assets/characters/custom/${file.name}`,
        modelKind: 'custom_glb',
        slot: 'head_top',
        defaultColors: makeColors('#FFFFFF', '#CBD5E1', '#3B82F6'),
        material: { roughness: 0.5, metalness: 0.1 },
        size: [0.5, 0.5, 0.5],
        offset: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        unlocked: true,
        rarity: 'Epic',
        version: '1.0.0',
        polyEstimate: Math.round(triCount),
        description: `Imported ${ext.toUpperCase()} (${meshCount} meshes, ${Math.round(triCount)} tris).`,
        isCustom: true,
        customGltfDataUrl: dataUrl,
      };
      onUpdateCatalog([imported, ...catalog]);
      setSelectedId(id);
      setStatusMsg({ type: 'ok', text: `Validated & imported ${file.name} (${Math.round(triCount)} tris).` });
    } catch {
      setStatusMsg({ type: 'err', text: 'Could not parse GLB/glTF file. Ensure binary/JSON structure is valid.' });
    }
  };

  // Validated PNG Texture Import
  const handleImportPng = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selected) return;

    if (file.type !== 'image/png' && !file.name.toLowerCase().endsWith('.png')) {
      setStatusMsg({ type: 'err', text: 'Invalid texture format. Please upload a .png file.' });
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setStatusMsg({ type: 'err', text: 'Texture PNG must be under 4 MB.' });
      return;
    }

    const dataUrl = await new Promise<string>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.readAsDataURL(file);
    });

    const img = new Image();
    img.onload = () => {
      if (img.width > 2048 || img.height > 2048) {
        setStatusMsg({ type: 'err', text: 'Texture exceeds 2048×2048 game optimization limit.' });
        return;
      }
      updateSelected({
        defaultColors: {
          ...selected.defaultColors,
          customTextureDataUrl: dataUrl,
        },
      });
      setStatusMsg({ type: 'ok', text: `Applied ${img.width}×${img.height} PNG texture to "${selected.name}".` });
    };
    img.src = dataUrl;
  };

  // Validated Asset JSON Import
  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed.id !== 'string' || typeof parsed.name !== 'string' || typeof parsed.category !== 'string') {
        setStatusMsg({ type: 'err', text: 'Invalid Asset JSON schema (requires id, name, category).' });
        return;
      }
      const imported: ModularAsset = {
        ...parsed,
        isCustom: true,
        offset: parsed.offset || DEFAULT_TRANSFORM.position,
        rotation: parsed.rotation || DEFAULT_TRANSFORM.rotation,
        scale: parsed.scale || DEFAULT_TRANSFORM.scale,
      };
      onUpdateCatalog([imported, ...catalog.filter((a) => a.id !== imported.id)]);
      setSelectedId(imported.id);
      setStatusMsg({ type: 'ok', text: `Imported asset config "${imported.name}".` });
    } catch {
      setStatusMsg({ type: 'err', text: 'Failed to parse Asset JSON file.' });
    }
  };

  const handleExportAssetJson = () => {
    if (!selected) return;
    const blob = new Blob([JSON.stringify(selected, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selected.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-40 bg-slate-900/45 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-6xl h-[86vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">Modular Asset Manager & Editor</h2>
            <p className="text-xs text-slate-500">
              Manage /assets/characters/ library · Import GLB/glTF/PNG/JSON · Export game-ready GLB
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <input ref={glbInputRef} type="file" accept=".glb,.gltf" onChange={handleImportGlb} className="hidden" />
            <input ref={pngInputRef} type="file" accept=".png,image/png" onChange={handleImportPng} className="hidden" />
            <input ref={jsonInputRef} type="file" accept=".json,application/json" onChange={handleImportJson} className="hidden" />

            <button
              onClick={handleAddNewAsset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              New Asset
            </button>
            <button
              onClick={() => glbInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import GLB/glTF
            </button>
            <button
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5" />
              Import JSON
            </button>
            <button
              onClick={onExportGlb}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer"
            >
              <Package className="w-3.5 h-3.5" />
              Export GLB
            </button>
            <button
              onClick={onExportPng}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export PNG
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
              aria-label="Close Asset Editor"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {statusMsg && (
          <div
            className={`px-5 py-2 text-xs font-medium border-b ${
              statusMsg.type === 'ok'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Body split */}
        <div className="flex-1 flex min-h-0">
          {/* Asset List */}
          <div className="w-80 border-r border-slate-200 flex flex-col bg-slate-50/50">
            <div className="p-3 border-b border-slate-200">
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value as AssetCategory | 'all')}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
              >
                <option value="all">All Categories ({catalog.length})</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c} ({catalog.filter((a) => a.category === c).length})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex-1 overflow-y-auto studio-scroll p-2 space-y-1">
              {filtered.map((a) => (
                <button
                  key={a.id}
                  onClick={() => setSelectedId(a.id)}
                  className={`w-full p-2 rounded-lg text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                    selected?.id === a.id
                      ? 'bg-blue-50 border border-blue-400'
                      : 'hover:bg-white border border-transparent'
                  }`}
                >
                  <div className="w-10 h-10 rounded-md bg-white border border-slate-200 p-1 shrink-0 flex items-center justify-center">
                    {a.customThumbnailDataUrl ? (
                      <img src={a.customThumbnailDataUrl} alt={a.name} referrerPolicy="no-referrer" className="w-full h-full object-contain" />
                    ) : (
                      <div className="w-full h-full" dangerouslySetInnerHTML={{ __html: getAssetThumbnailSvg(a) }} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900 truncate">{a.name}</div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">{a.assetPath}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Selected Asset Form */}
          <div className="flex-1 overflow-y-auto studio-scroll p-6">
            {selected ? (
              <div className="max-w-3xl space-y-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-20 h-20 rounded-xl bg-slate-100 border border-slate-200 p-2 flex items-center justify-center">
                      {selected.customThumbnailDataUrl ? (
                        <img
                          src={selected.customThumbnailDataUrl}
                          alt={selected.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <div className="w-full h-full" dangerouslySetInnerHTML={{ __html: getAssetThumbnailSvg(selected) }} />
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-mono text-slate-500">{selected.id} · v{selected.version}</div>
                      <h3 className="font-display text-xl font-bold text-slate-900">{selected.name}</h3>
                      <p className="text-xs text-slate-600 mt-0.5">{selected.description}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => {
                        const thumb = onCaptureThumbnail();
                        if (thumb) {
                          updateSelected({ customThumbnailDataUrl: thumb });
                          setStatusMsg({ type: 'ok', text: `Captured 3D snapshot thumbnail for "${selected.name}".` });
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Capture Thumbnail
                    </button>
                    <button
                      onClick={() => pngInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      Import PNG Texture
                    </button>
                    <button
                      onClick={handleExportAssetJson}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg cursor-pointer"
                    >
                      <FileJson className="w-3.5 h-3.5" />
                      Export JSON
                    </button>
                    {selected.isCustom && (
                      <button
                        onClick={handleDeleteSelected}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-200">
                  <label className="space-y-1">
                    <span className="text-xs font-medium text-slate-700">Asset Name</span>
                    <input
                      type="text"
                      value={selected.name}
                      onChange={(e) => updateSelected({ name: e.target.value })}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-medium text-slate-700">Virtual Asset Path</span>
                    <input
                      type="text"
                      value={selected.assetPath}
                      onChange={(e) => updateSelected({ assetPath: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-medium text-slate-700">Category</span>
                    <select
                      value={selected.category}
                      onChange={(e) => updateSelected({ category: e.target.value as AssetCategory })}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-medium text-slate-700">Attachment Slot</span>
                    <select
                      value={selected.slot}
                      onChange={(e) => updateSelected({ slot: e.target.value as AttachSlot })}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      {SLOTS.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-medium text-slate-700">Rarity</span>
                    <select
                      value={selected.rarity}
                      onChange={(e) => updateSelected({ rarity: e.target.value as Rarity })}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      {(['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'] as Rarity[]).map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg self-end cursor-pointer">
                    <span className="text-xs font-medium text-slate-700">Unlocked in Creator</span>
                    <input
                      type="checkbox"
                      checked={selected.unlocked}
                      onChange={(e) => updateSelected({ unlocked: e.target.checked })}
                      className="accent-blue-600"
                    />
                  </label>
                </div>

                {/* Material & Default Colors */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-200">
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700">Material Roughness</span>
                      <span className="font-mono tabular-nums">{selected.material.roughness.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={selected.material.roughness}
                      onChange={(e) =>
                        updateSelected({
                          material: { ...selected.material, roughness: parseFloat(e.target.value) },
                        })
                      }
                      className="w-full accent-blue-600"
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700">Material Metalness</span>
                      <span className="font-mono tabular-nums">{selected.material.metalness.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={selected.material.metalness}
                      onChange={(e) =>
                        updateSelected({
                          material: { ...selected.material, metalness: parseFloat(e.target.value) },
                        })
                      }
                      className="w-full accent-blue-600"
                    />
                  </div>

                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <span>Default Primary</span>
                      <input
                        type="color"
                        value={selected.defaultColors.primary}
                        onChange={(e) =>
                          updateSelected({
                            defaultColors: { ...selected.defaultColors, primary: e.target.value.toUpperCase() },
                          })
                        }
                        className="w-7 h-7 rounded border border-slate-200"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <span>Secondary</span>
                      <input
                        type="color"
                        value={selected.defaultColors.secondary}
                        onChange={(e) =>
                          updateSelected({
                            defaultColors: { ...selected.defaultColors, secondary: e.target.value.toUpperCase() },
                          })
                        }
                        className="w-7 h-7 rounded border border-slate-200"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <span>Accent</span>
                      <input
                        type="color"
                        value={selected.defaultColors.accent}
                        onChange={(e) =>
                          updateSelected({
                            defaultColors: { ...selected.defaultColors, accent: e.target.value.toUpperCase() },
                          })
                        }
                        className="w-7 h-7 rounded border border-slate-200"
                      />
                    </label>
                  </div>

                  <div className="text-xs text-slate-500 flex items-center gap-3 font-mono tabular-nums">
                    <span>Budget: {selected.polyEstimate} tris</span>
                    <span>·</span>
                    <span>Size: {selected.size.map((n) => n.toFixed(2)).join(' × ')}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-sm text-slate-500">Select an asset from the library to edit.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
