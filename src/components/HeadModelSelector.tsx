import React, { useEffect, useRef, useState } from 'react';
import { Code2, Trash2, Upload } from 'lucide-react';
import {
  DEFAULT_CUSTOM_HEAD_ID,
  deleteCustomHeadGlb,
  exportCustomHeadAsThreeJsCode,
  getCachedCustomHead,
  hydrateAllCustomHeadsFromDb,
  importCustomHeadGlbFile,
  subscribeCustomHeads,
} from '@/src/engine/customHeadGlb';
import { BodyProportionsConfig, CustomHeadGlbConfig } from '@/src/types/character';
import { DEFAULT_BODY_PROPORTIONS } from '@/src/assets/characters/catalog';

interface HeadModelSelectorProps {
  headModel?: 'default' | 'anime' | 'custom_glb';
  baseModel: string;
  customHead?: CustomHeadGlbConfig;
  proportions?: BodyProportionsConfig;
  onUpdateHeadModel: (
    headModel: 'default' | 'anime' | 'custom_glb',
    customHead?: CustomHeadGlbConfig,
  ) => void;
  onUpdateCustomHead?: (patch: Partial<CustomHeadGlbConfig>) => void;
  onUpdateProportions?: (patch: Partial<BodyProportionsConfig>) => void;
  compact?: boolean;
  hideKartunSliders?: boolean;
}

export const DEFAULT_CUSTOM_HEAD_CONFIG: CustomHeadGlbConfig = {
  id: DEFAULT_CUSTOM_HEAD_ID,
  fileName: '',
  scale: 1,
  offsetY: 0,
  offsetZ: 0,
  rotY: 0,
  useSkinColor: false,
  hideDefaultEars: true,
};

export const HeadModelSelector: React.FC<HeadModelSelectorProps> = ({
  headModel,
  baseModel,
  customHead,
  proportions,
  onUpdateHeadModel,
  onUpdateCustomHead,
  onUpdateProportions,
  compact = false,
  hideKartunSliders = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rev, setRev] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void hydrateAllCustomHeadsFromDb();
    return subscribeCustomHeads(() => setRev((v) => v + 1));
  }, []);

  const activeHeadId = customHead?.id || DEFAULT_CUSTOM_HEAD_ID;
  const cached = getCachedCustomHead(activeHeadId);
  void rev;

  const activeMode: 'default' | 'anime' | 'custom_glb' =
    headModel === 'custom_glb'
      ? 'custom_glb'
      : headModel === 'anime' ||
          (headModel as string) === 'dummy13' ||
          (!headModel && baseModel === 'base_05')
        ? 'anime'
        : 'default';

  const cfg: CustomHeadGlbConfig = {
    ...DEFAULT_CUSTOM_HEAD_CONFIG,
    ...(customHead || {}),
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    setErrorMsg(null);
    try {
      const tpl = await importCustomHeadGlbFile(file, DEFAULT_CUSTOM_HEAD_ID);
      const nextCfg: CustomHeadGlbConfig = {
        ...DEFAULT_CUSTOM_HEAD_CONFIG,
        ...(customHead || {}),
        id: tpl.id,
        fileName: tpl.fileName,
      };
      onUpdateHeadModel('custom_glb', nextCfg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file GLB/glTF.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadThreeJs = () => {
    const exported = exportCustomHeadAsThreeJsCode(activeHeadId);
    if (!exported) return;
    const blob = new Blob([exported.code], { type: 'text/typescript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exported.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRemoveGlb = async () => {
    await deleteCustomHeadGlb(activeHeadId);
    onUpdateHeadModel('anime');
  };

  return (
    <div className="space-y-2 pb-1">
      <span className="block text-[11px] font-medium text-slate-600">Model Kepala</span>
      <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-lg">
        {(
          [
            { id: 'default', label: 'Standar' },
            { id: 'anime', label: 'Kartun 3D' },
            { id: 'custom_glb', label: 'Custom GLB' },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              if (opt.id === 'custom_glb' && !cached) {
                onUpdateHeadModel('custom_glb', cfg);
                fileInputRef.current?.click();
              } else {
                onUpdateHeadModel(opt.id);
              }
            }}
            className={`py-1.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
              activeMode === opt.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf"
        onChange={handleFileChange}
        className="hidden"
      />

      {activeMode === 'anime' && !hideKartunSliders && onUpdateProportions && (() => {
        const bp: BodyProportionsConfig = { ...DEFAULT_BODY_PROPORTIONS, ...(proportions || {}) };
        return (
          <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-800">Ukuran Cylinder Kepala</span>
              <button
                type="button"
                onClick={() => onUpdateProportions({ headHeight: 1, headWidth: 1, headDepth: 1 })}
                className="text-[10px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                Reset
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-slate-600 tabular-nums">
                <span>Panjang Cylinder Kepala</span>
                <span>{bp.headHeight.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.55}
                max={1.85}
                step={0.01}
                value={bp.headHeight}
                onChange={(e) => onUpdateProportions({ headHeight: parseFloat(e.target.value) })}
                className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
              <div className="flex justify-between text-[9px] text-slate-400">
                <span>Pendek</span>
                <span>Panjang</span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-slate-600 tabular-nums">
                <span>Lebar Cylinder Kepala</span>
                <span>{bp.headWidth.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.50}
                max={1.70}
                step={0.01}
                value={bp.headWidth}
                onChange={(e) => onUpdateProportions({ headWidth: parseFloat(e.target.value) })}
                className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
              <div className="flex justify-between text-[9px] text-slate-400">
                <span>Ramping</span>
                <span>Lebar</span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-slate-600 tabular-nums">
                <span>Tebal Samping Cylinder</span>
                <span>{bp.headDepth.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.45}
                max={1.65}
                step={0.01}
                value={bp.headDepth}
                onChange={(e) => onUpdateProportions({ headDepth: parseFloat(e.target.value) })}
                className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
              <div className="flex justify-between text-[9px] text-slate-400">
                <span>Tipis</span>
                <span>Tebal</span>
              </div>
            </div>
          </div>
        );
      })()}

      {activeMode === 'custom_glb' && (
        <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-slate-800 truncate">
                {cached ? cached.fileName : cfg.fileName || 'Belum ada file .glb'}
              </p>
              {cached && (
                <p className="text-[10px] text-slate-500 tabular-nums">
                  {cached.meshCount} mesh · {cached.triangles.toLocaleString()} tris
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 rounded-lg cursor-pointer shrink-0"
            >
              <Upload className="w-3 h-3" />
              {busy ? 'Memuat...' : cached ? 'Ganti GLB' : 'Pilih .glb'}
            </button>
          </div>

          {errorMsg && (
            <p className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
              {errorMsg}
            </p>
          )}

          {cached && !compact && onUpdateCustomHead && (
            <div className="space-y-2 pt-1 border-t border-slate-200/80">
              <label className="flex items-center justify-between text-[11px] text-slate-700 cursor-pointer">
                <span>Ikuti Warna Kulit Karakter</span>
                <input
                  type="checkbox"
                  checked={cfg.useSkinColor}
                  onChange={(e) => onUpdateCustomHead({ useSkinColor: e.target.checked })}
                  className="accent-blue-600 cursor-pointer"
                />
              </label>

              <div className="space-y-1">
                <div className="flex justify-between text-[10px] text-slate-500 tabular-nums">
                  <span>Skala GLB</span>
                  <span>{cfg.scale.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.45}
                  max={1.8}
                  step={0.01}
                  value={cfg.scale}
                  onChange={(e) => onUpdateCustomHead({ scale: parseFloat(e.target.value) })}
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[10px] text-slate-500 tabular-nums">
                  <span>Posisi Naik / Turun (Y)</span>
                  <span>{cfg.offsetY.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-0.35}
                  max={0.35}
                  step={0.01}
                  value={cfg.offsetY}
                  onChange={(e) => onUpdateCustomHead({ offsetY: parseFloat(e.target.value) })}
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[10px] text-slate-500 tabular-nums">
                  <span>Posisi Maju / Mundur (Z)</span>
                  <span>{cfg.offsetZ.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-0.3}
                  max={0.3}
                  step={0.01}
                  value={cfg.offsetZ}
                  onChange={(e) => onUpdateCustomHead({ offsetZ: parseFloat(e.target.value) })}
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[10px] text-slate-500 tabular-nums">
                  <span>Putar Arah Kepala</span>
                  <span>{Math.round(cfg.rotY)}°</span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={15}
                  value={cfg.rotY}
                  onChange={(e) => onUpdateCustomHead({ rotY: parseFloat(e.target.value) })}
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
              </div>

              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadThreeJs}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <Code2 className="w-3 h-3" />
                  Export Three.js (.ts)
                </button>
                <button
                  type="button"
                  onClick={handleRemoveGlb}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-red-600 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                  title="Hapus GLB Kepala"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
