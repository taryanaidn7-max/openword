import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, Trash2, Upload } from 'lucide-react';
import { COLOR_PALETTES, DEFAULT_TRANSFORM } from '@/src/assets/characters/catalog';
import {
  deleteCustomHairGlb,
  hydrateAllCustomHairsFromDb,
  importCustomHairGlbFile,
  listCachedCustomHairs,
  subscribeCustomHairs,
} from '@/src/engine/customHairGlb';
import {
  ColorConfig,
  CustomHairGlbConfig,
  HairColorMode,
  HairFinishType,
  PartCustomization,
  TransformConfig,
} from '@/src/types/character';

export const HAIR_COLOR_MODES: { id: HairColorMode; label: string }[] = [
  { id: 'original', label: 'Asli GLB' },
  { id: 'solid', label: 'Normal' },
  { id: 'gradient', label: 'Gradasi' },
  { id: 'gradient_lr', label: 'Split Kiri-Kanan' },
  { id: 'highlights', label: 'Highlight' },
  { id: 'rainbow', label: 'Pelangi' },
];

export const HAIR_FINISH_MODES: { id: HairFinishType; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'matte', label: 'Matte' },
  { id: 'glossy', label: 'Glossy' },
  { id: 'metallic', label: 'Metalik' },
  { id: 'pearl', label: 'Pearl' },
  { id: 'neon', label: 'Neon' },
  { id: 'transparent', label: 'Kristal' },
];

interface HairGlbPanelProps {
  hair: PartCustomization;
  onSelectBuiltinHair: (assetId: string) => void;
  onEquipCustomHairGlb: (
    customGlb: CustomHairGlbConfig,
    colors?: Partial<ColorConfig>,
    transform?: TransformConfig,
  ) => void;
  onUpdateCustomHairGlb: (patch: Partial<CustomHairGlbConfig>) => void;
  onUpdateHairColors: (colors: ColorConfig) => void;
  onUpdateHairTransform: (transform: TransformConfig) => void;
  onSelectHairSlotForInspect?: () => void;
}

export const HairGlbPanel: React.FC<HairGlbPanelProps> = ({
  hair,
  onSelectBuiltinHair,
  onEquipCustomHairGlb,
  onUpdateCustomHairGlb,
  onUpdateHairColors,
  onUpdateHairTransform,
  onSelectHairSlotForInspect,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rev, setRev] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void hydrateAllCustomHairsFromDb();
    return subscribeCustomHairs(() => setRev((v) => v + 1));
  }, []);

  void rev;
  const cachedList = listCachedCustomHairs();
  const isCustomActive = hair.assetId === 'hair_custom_glb' && Boolean(hair.customGlb?.id);
  const activeCustomId = hair.customGlb?.id;
  const currentColorMode: HairColorMode = hair.customGlb?.colorMode ?? 'original';
  const currentFinish: HairFinishType = hair.customGlb?.finish ?? hair.finish ?? 'normal';
  const tf: TransformConfig = hair.transform || DEFAULT_TRANSFORM;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    setErrorMsg(null);
    try {
      const tpl = await importCustomHairGlbFile(file);
      onEquipCustomHairGlb(
        {
          id: tpl.id,
          fileName: tpl.fileName,
          colorMode: currentColorMode,
          finish: currentFinish,
        },
        undefined,
        { ...DEFAULT_TRANSFORM },
      );
      onSelectHairSlotForInspect?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file GLB rambut.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteCustomHairGlb(id);
    if (isCustomActive && activeCustomId === id) {
      const remaining = listCachedCustomHairs();
      if (remaining.length > 0) {
        onEquipCustomHairGlb({
          id: remaining[0].id,
          fileName: remaining[0].fileName,
          colorMode: currentColorMode,
          finish: currentFinish,
        });
      } else {
        onSelectBuiltinHair('hair_none');
      }
    }
  };

  const uniformScale = Number(((tf.scale[0] + tf.scale[1] + tf.scale[2]) / 3).toFixed(2));

  return (
    <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/85 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-slate-800">Import Rambut GLB</div>
          <div className="text-[10px] text-slate-500">Upload .glb / .gltf custom</div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 rounded-lg cursor-pointer shrink-0"
        >
          <Upload className="w-3 h-3" />
          {busy ? 'Memuat...' : 'Import GLB'}
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf"
        onChange={handleUpload}
        className="hidden"
      />

      {errorMsg && (
        <p className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
          {errorMsg}
        </p>
      )}

      {cachedList.length > 0 && (
        <div className="space-y-1">
          {cachedList.map((tpl) => {
            const selected = isCustomActive && activeCustomId === tpl.id;
            return (
              <div
                key={tpl.id}
                className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg border text-[11px] ${
                  selected
                    ? 'bg-blue-50 border-blue-500 text-blue-900'
                    : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onEquipCustomHairGlb({
                      id: tpl.id,
                      fileName: tpl.fileName,
                      colorMode: currentColorMode,
                      finish: currentFinish,
                    });
                    onSelectHairSlotForInspect?.();
                  }}
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <div className="font-semibold truncate">{tpl.fileName}</div>
                  <div className="text-[10px] opacity-75 tabular-nums">
                    {tpl.meshCount} mesh · {tpl.triangles.toLocaleString()} tris
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(tpl.id)}
                  className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                  title="Hapus Rambut GLB"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {isCustomActive && (
        <div className="space-y-3 pt-2 border-t border-slate-200/80">
          {/* Ukuran & Posisi */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-800">Ukuran & Posisi</span>
              <button
                type="button"
                onClick={() => onUpdateHairTransform({ ...DEFAULT_TRANSFORM })}
                className="inline-flex items-center gap-1 text-[10px] text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                Reset
              </button>
            </div>

            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-slate-600 tabular-nums">
                <span>Ukuran (Skala)</span>
                <span>{uniformScale.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.35}
                max={2.2}
                step={0.02}
                value={uniformScale}
                onChange={(e) => {
                  const s = parseFloat(e.target.value);
                  onUpdateHairTransform({ ...tf, scale: [s, s, s] });
                }}
                className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(['X (Lebar)', 'Y (Tinggi)', 'Z (Tebal)'] as const).map((lbl, idx) => (
                <div key={lbl} className="space-y-0.5">
                  <div className="flex justify-between text-[9px] text-slate-500 tabular-nums">
                    <span>{lbl.split(' ')[0]}</span>
                    <span>{tf.scale[idx].toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.0}
                    step={0.02}
                    value={tf.scale[idx]}
                    onChange={(e) => {
                      const nextScale: [number, number, number] = [...tf.scale] as [number, number, number];
                      nextScale[idx] = parseFloat(e.target.value);
                      onUpdateHairTransform({ ...tf, scale: nextScale });
                    }}
                    className="w-full accent-blue-600 h-1 bg-slate-200 rounded-lg cursor-pointer"
                  />
                </div>
              ))}
            </div>

            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-slate-600 tabular-nums">
                <span>Posisi Kiri / Kanan (X)</span>
                <span>{tf.position[0].toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={-0.45}
                max={0.45}
                step={0.01}
                value={tf.position[0]}
                onChange={(e) => {
                  const pos: [number, number, number] = [...tf.position] as [number, number, number];
                  pos[0] = parseFloat(e.target.value);
                  onUpdateHairTransform({ ...tf, position: pos });
                }}
                className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
            </div>

            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-slate-600 tabular-nums">
                <span>Posisi Naik / Turun (Y)</span>
                <span>{tf.position[1].toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={-0.5}
                max={0.5}
                step={0.01}
                value={tf.position[1]}
                onChange={(e) => {
                  const pos: [number, number, number] = [...tf.position] as [number, number, number];
                  pos[1] = parseFloat(e.target.value);
                  onUpdateHairTransform({ ...tf, position: pos });
                }}
                className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
            </div>

            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-slate-600 tabular-nums">
                <span>Posisi Maju / Mundur (Z)</span>
                <span>{tf.position[2].toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={-0.45}
                max={0.45}
                step={0.01}
                value={tf.position[2]}
                onChange={(e) => {
                  const pos: [number, number, number] = [...tf.position] as [number, number, number];
                  pos[2] = parseFloat(e.target.value);
                  onUpdateHairTransform({ ...tf, position: pos });
                }}
                className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-600 tabular-nums">
                  <span>Putar (Y)</span>
                  <span>{Math.round(tf.rotation[1])}°</span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={5}
                  value={tf.rotation[1]}
                  onChange={(e) => {
                    const rot: [number, number, number] = [...tf.rotation] as [number, number, number];
                    rot[1] = parseFloat(e.target.value);
                    onUpdateHairTransform({ ...tf, rotation: rot });
                  }}
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
              </div>
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-600 tabular-nums">
                  <span>Miring (X)</span>
                  <span>{Math.round(tf.rotation[0])}°</span>
                </div>
                <input
                  type="range"
                  min={-45}
                  max={45}
                  step={2}
                  value={tf.rotation[0]}
                  onChange={(e) => {
                    const rot: [number, number, number] = [...tf.rotation] as [number, number, number];
                    rot[0] = parseFloat(e.target.value);
                    onUpdateHairTransform({ ...tf, rotation: rot });
                  }}
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Mode Warna */}
          <div className="space-y-1.5 pt-2 border-t border-slate-200/80">
            <span className="block text-[11px] font-semibold text-slate-800">Mode Warna</span>
            <div className="grid grid-cols-3 gap-1">
              {HAIR_COLOR_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onUpdateCustomHairGlb({ colorMode: m.id })}
                  className={`py-1 px-1.5 text-[10px] font-medium rounded-md border cursor-pointer truncate ${
                    currentColorMode === m.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Color Pickers when custom color active */}
          {currentColorMode !== 'original' && currentColorMode !== 'rainbow' && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1">
                {COLOR_PALETTES.hairTones.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onUpdateHairColors({ ...hair.colors, primary: hex })}
                    className={`w-5 h-5 rounded border cursor-pointer ${
                      hair.colors.primary.toUpperCase() === hex
                        ? 'ring-2 ring-blue-500 border-white'
                        : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="flex items-center justify-between gap-1 bg-white border border-slate-200 rounded-md px-2 py-1 text-[10px] text-slate-700">
                  <span>Utama</span>
                  <input
                    type="color"
                    value={/^#[0-9A-Fa-f]{6}$/.test(hair.colors.primary) ? hair.colors.primary : '#3E2723'}
                    onChange={(e) =>
                      onUpdateHairColors({ ...hair.colors, primary: e.target.value.toUpperCase() })
                    }
                    className="w-5 h-5 rounded cursor-pointer border-0 p-0 bg-transparent"
                  />
                </label>
                {currentColorMode !== 'solid' && (
                  <label className="flex items-center justify-between gap-1 bg-white border border-slate-200 rounded-md px-2 py-1 text-[10px] text-slate-700">
                    <span>Gradasi</span>
                    <input
                      type="color"
                      value={/^#[0-9A-Fa-f]{6}$/.test(hair.colors.secondary) ? hair.colors.secondary : '#F59E0B'}
                      onChange={(e) =>
                        onUpdateHairColors({ ...hair.colors, secondary: e.target.value.toUpperCase() })
                      }
                      className="w-5 h-5 rounded cursor-pointer border-0 p-0 bg-transparent"
                    />
                  </label>
                )}
              </div>
            </div>
          )}

          {/* Efek Bahan / Finish */}
          <div className="space-y-1.5 pt-2 border-t border-slate-200/80">
            <span className="block text-[11px] font-semibold text-slate-800">Efek Bahan</span>
            <div className="grid grid-cols-4 gap-1">
              {HAIR_FINISH_MODES.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onUpdateCustomHairGlb({ finish: f.id })}
                  className={`py-1 px-1 text-[10px] font-medium rounded-md border cursor-pointer truncate ${
                    currentFinish === f.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
