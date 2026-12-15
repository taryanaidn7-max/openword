import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Boxes,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Dices,
  Feather,
  Gamepad2,
  Heart,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  ANIMATION_LIST,
  CHARACTER_PRESETS,
  EMOTION_PRESETS,
} from '@/src/assets/characters/catalog';
import { Viewport3D, Viewport3DHandle } from '@/src/components/Viewport3D';
import {
  renderCharacterSheetSnapshots,
  renderPresetThumbnails,
  SheetSnapshots,
} from '@/src/engine/sheetRenderer';
import {
  AnimationId,
  BackgroundId,
  CharacterConfig,
  EmotionId,
  ModularAsset,
  StudioStats,
} from '@/src/types/character';

interface StudioSheetViewProps {
  config: CharacterConfig;
  catalog: ModularAsset[];
  activeAnimation: AnimationId;
  background: BackgroundId;
  stats: StudioStats;
  viewportRef?: React.RefObject<Viewport3DHandle | null>;
  onSelectAnimation: (anim: AnimationId) => void;
  onSetEmotion: (emotion: EmotionId) => void;
  onLoadPreset: (preset: CharacterConfig) => void;
  onQuickTint: (primaryHex: string, accentHex: string) => void;
  onRandomize: () => void;
  onReset: () => void;
  onOpenCreator: () => void;
  onOpenHatEditor: () => void;
  onRemoveHat: () => void;
  onOpenSandbox: () => void;
  onStatsChange: (stats: StudioStats) => void;
}

const QUICK_PALETTES = [
  { name: 'Kobi Red', primary: '#EF4444', accent: '#FBBF24' },
  { name: 'Sky Blue', primary: '#3B82F6', accent: '#93C5FD' },
  { name: 'Sunny Gold', primary: '#F59E0B', accent: '#FDE047' },
  { name: 'Mint Trail', primary: '#10B981', accent: '#A7F3D0' },
  { name: 'Blossom Pink', primary: '#EC4899', accent: '#FDE047' },
  { name: 'Night Slate', primary: '#1E293B', accent: '#EF4444' },
];

export const StudioSheetView: React.FC<StudioSheetViewProps> = ({
  config,
  catalog,
  activeAnimation,
  background,
  stats,
  viewportRef,
  onSelectAnimation,
  onSetEmotion,
  onLoadPreset,
  onQuickTint,
  onRandomize,
  onReset,
  onOpenCreator,
  onOpenHatEditor,
  onRemoveHat,
  onOpenSandbox,
  onStatsChange,
}) => {
  const internalViewportRef = useRef<Viewport3DHandle>(null);
  const heroViewportRef = viewportRef ?? internalViewportRef;
  const [snapshots, setSnapshots] = useState<SheetSnapshots | null>(null);
  const [presetThumbs, setPresetThumbs] = useState<Record<string, string>>({});
  const [showAllEmotions, setShowAllEmotions] = useState(false);

  // Horizontal cursor-drag & arrow slide state for Pilihan Kostum
  const presetSliderRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef({ isDown: false, startX: 0, scrollLeft: 0, dragged: false });
  const [isDraggingSlider, setIsDraggingSlider] = useState(false);
  const [canSlideLeft, setCanSlideLeft] = useState(false);
  const [canSlideRight, setCanSlideRight] = useState(false);

  const syncSliderArrows = () => {
    const el = presetSliderRef.current;
    if (!el) return;
    setCanSlideLeft(el.scrollLeft > 4);
    setCanSlideRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    syncSliderArrows();
    const el = presetSliderRef.current;
    if (!el) return;
    const ro = new ResizeObserver(syncSliderArrows);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const handleSliderMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = presetSliderRef.current;
    if (!el || e.button !== 0) return;
    e.preventDefault();
    dragStateRef.current = {
      isDown: true,
      startX: e.pageX - el.offsetLeft,
      scrollLeft: el.scrollLeft,
      dragged: false,
    };
    setIsDraggingSlider(true);
  };

  const handleSliderMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = presetSliderRef.current;
    if (!el || !dragStateRef.current.isDown) return;
    const x = e.pageX - el.offsetLeft;
    const delta = x - dragStateRef.current.startX;
    if (Math.abs(delta) > 5) dragStateRef.current.dragged = true;
    el.scrollLeft = dragStateRef.current.scrollLeft - delta;
  };

  const endSliderDrag = () => {
    dragStateRef.current.isDown = false;
    setIsDraggingSlider(false);
  };

  const slidePresetsBy = (dir: -1 | 1) => {
    const el = presetSliderRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 240, behavior: 'smooth' });
  };

  // Render live 3D turnaround, action poses, and expression portraits offscreen
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const next = renderCharacterSheetSnapshots(config, catalog);
        setSnapshots(next);
      } catch {
        // Fallback safely if software GL is momentarily busy
      }
    }, 90);
    return () => window.clearTimeout(timer);
  }, [config, catalog]);

  // Render the 5 costume preset thumbnails once (or when catalog updates)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setPresetThumbs(renderPresetThumbnails(CHARACTER_PRESETS, catalog));
      } catch {
        // Ignore if context unavailable
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [catalog]);

  const activeSwatches = useMemo(() => {
    return [
      { label: 'Primary', hex: config.clothing.top.colors.primary },
      { label: 'Accent', hex: config.clothing.headwear.colors.accent },
      { label: 'Trim', hex: config.clothing.top.colors.secondary },
      { label: 'Bottom', hex: config.clothing.bottom.colors.primary },
      { label: 'Hair', hex: config.hair.colors.primary },
    ];
  }, [config]);

  const handleTurnaroundClick = (label: string) => {
    const ctrl = heroViewportRef.current;
    if (!ctrl) return;
    if (label === 'Front') ctrl.setCustomView([0, 0.78, 2.12], [0, 0.70, 0]);
    else if (label === 'Left') ctrl.setCustomView([-2.12, 0.78, 0], [0, 0.70, 0]);
    else if (label === 'Back') ctrl.setCustomView([0, 0.78, -2.12], [0, 0.70, 0]);
    else if (label === 'Right') ctrl.setCustomView([2.12, 0.78, 0], [0, 0.70, 0]);
  };

  return (
    <div className="flex-1 overflow-y-auto studio-scroll bg-[#EBF5FF] px-4 py-4 md:px-6 md:py-5">
      <div className="max-w-[1320px] mx-auto space-y-4">
        {/* TOP BENTO GRID: HERO 3D STAGE (LEFT) + TURN AROUND & ACTION POSE (RIGHT) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* HERO STAGE */}
          <section className="lg:col-span-5 relative h-[430px] lg:h-[510px] rounded-2xl overflow-hidden border-2 border-white bg-sky-100 shadow-sm">
            <Viewport3D
              ref={heroViewportRef}
              config={config}
              catalog={catalog}
              activeAnimation={activeAnimation}
              background={background}
              sandboxMode={false}
              onStatsChange={onStatsChange}
            />

            {/* Top-left character title badge */}
            <div className="absolute top-3 left-3 pointer-events-none flex items-center gap-2">
              <div className="px-3 py-1.5 rounded-xl bg-white/95 border border-sky-200 shadow-xs">
                <p className="font-display font-bold text-xs text-slate-900 leading-tight">
                  {config.name}
                </p>
                <p className="text-[10px] text-slate-500 font-medium capitalize">
                  {config.personality} · {config.face.emotion.replace('_', ' ')}
                </p>
              </div>
            </div>

            {/* Top-right Quick Studio Actions */}
            <div className="absolute top-3 right-3 flex items-center gap-1 bg-white/95 border border-sky-200 rounded-xl p-1 shadow-xs">
              <button
                onClick={onRandomize}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-sky-50 hover:text-blue-700 rounded-lg transition-colors cursor-pointer"
                title="Randomize Character"
              >
                <Dices className="w-3.5 h-3.5 text-blue-600" />
                Random
              </button>
              <button
                onClick={onReset}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-sky-50 rounded-lg transition-colors cursor-pointer"
                title="Reset Character"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Bottom Floating Bar: Orbit Presets + Customize CTA */}
            <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-white/95 border border-sky-200 rounded-xl p-1 shadow-xs">
                <button
                  onClick={() => heroViewportRef.current?.setCameraPreset('hero')}
                  className="px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-sky-50 rounded-lg cursor-pointer"
                >
                  3/4
                </button>
                <button
                  onClick={() => heroViewportRef.current?.setCameraPreset('face')}
                  className="px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-sky-50 rounded-lg cursor-pointer"
                >
                  Face
                </button>
                <button
                  onClick={() => {
                    const url = heroViewportRef.current?.capturePng();
                    if (url) {
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${config.name.toLowerCase().replace(/\s+/g, '_')}.png`;
                      a.click();
                    }
                  }}
                  className="p-1 text-slate-700 hover:bg-sky-50 rounded-lg cursor-pointer"
                  title="Snapshot PNG"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={onRemoveHat}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-xl border shadow-xs transition-colors cursor-pointer ${
                    config.clothing.headwear.assetId === 'hat_none'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white/95 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border-sky-200'
                  }`}
                  title="Lepas Topi (Tanpa Topi)"
                >
                  Tanpa Topi
                </button>
                <button
                  onClick={onOpenHatEditor}
                  className="px-2.5 py-1.5 bg-white/95 hover:bg-sky-50 text-blue-700 border border-sky-200 text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
                  title="Buka Pengaturan Topi"
                >
                  Topi
                </button>
                <button
                  onClick={onOpenCreator}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Full Editor
                </button>
              </div>
            </div>
          </section>

          {/* RIGHT STACK: TURN AROUND + ACTION POSE */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            {/* TURN AROUND CARD */}
            <section className="rounded-2xl bg-white border border-sky-200/90 shadow-xs p-3.5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="inline-flex items-center px-4 py-1 rounded-xl bg-[#2563EB] text-white font-display font-bold text-sm tracking-tight">
                  Turn Around
                </h2>
                <span className="text-[11px] font-medium text-slate-500">
                  Click any angle to orbit 3D view
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2.5">
                {(snapshots?.turnaround || [
                  { label: 'Front', preset: 'front', yaw: 0, url: '' },
                  { label: 'Left', preset: 'side', yaw: 0, url: '' },
                  { label: 'Back', preset: 'back', yaw: 0, url: '' },
                  { label: 'Right', preset: 'side', yaw: 0, url: '' },
                ]).map((item) => (
                  <button
                    key={item.label}
                    onClick={() => handleTurnaroundClick(item.label)}
                    className="group flex flex-col items-center rounded-xl bg-[#F8FBFF] hover:bg-sky-50 border border-sky-100 hover:border-blue-400 p-2 transition-all cursor-pointer"
                  >
                    <div className="w-full h-32 flex items-center justify-center overflow-hidden">
                      {item.url ? (
                        <img
                          src={item.url}
                          alt={`${item.label} view`}
                          className="h-full w-auto object-contain transition-transform group-hover:scale-105"
                        />
                      ) : (
                        <div className="w-16 h-24 rounded-lg bg-sky-100" />
                      )}
                    </div>
                    <span className="mt-1 text-xs font-semibold text-slate-700 group-hover:text-blue-700">
                      {item.label}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* ACTION POSE CARD */}
            <section className="flex-1 rounded-2xl bg-white border border-sky-200/90 shadow-xs p-3.5 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="inline-flex items-center px-4 py-1 rounded-xl bg-[#2563EB] text-white font-display font-bold text-sm tracking-tight">
                  Action Pose
                </h2>
                <button
                  onClick={onOpenSandbox}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  <Gamepad2 className="w-3.5 h-3.5" />
                  Play in Town Sandbox
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {(snapshots?.actions || [
                  { id: 'run' as AnimationId, label: 'Run', url: '' },
                  { id: 'jump' as AnimationId, label: 'Jump', url: '' },
                  { id: 'walk' as AnimationId, label: 'Walk', url: '' },
                ]).map((act) => {
                  const active = activeAnimation === act.id;
                  return (
                    <button
                      key={act.id}
                      onClick={() => onSelectAnimation(act.id)}
                      className={`group flex flex-col items-center rounded-xl border p-2 transition-all cursor-pointer ${
                        active
                          ? 'bg-sky-50 border-blue-500 ring-2 ring-blue-500/20'
                          : 'bg-[#F8FBFF] hover:bg-sky-50 border-sky-100 hover:border-blue-300'
                      }`}
                    >
                      <div className="w-full h-32 flex items-center justify-center overflow-hidden">
                        {act.url ? (
                          <img
                            src={act.url}
                            alt={act.label}
                            className="h-full w-auto object-contain transition-transform group-hover:scale-105"
                          />
                        ) : (
                          <div className="w-16 h-24 rounded-lg bg-sky-100" />
                        )}
                      </div>
                      <span
                        className={`mt-1 text-xs font-semibold ${
                          active ? 'text-blue-700' : 'text-slate-700'
                        }`}
                      >
                        {act.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Quick strip for remaining 11 game animations */}
              <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto">
                {ANIMATION_LIST.filter((a) => !['run', 'jump', 'walk'].includes(a.id)).map((a) => (
                  <button
                    key={a.id}
                    onClick={() => onSelectAnimation(a.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      activeAnimation === a.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-sky-100 hover:text-blue-700'
                    }`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </section>
          </div>
        </div>

        {/* MIDDLE BENTO GRID: EXPRESSION (8 COLS) + FEATURES & COLOR PALETTE (4 COLS) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* EXPRESSION CARD */}
          <section className="lg:col-span-8 rounded-2xl bg-white border border-sky-200/90 shadow-xs p-3.5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="inline-flex items-center px-4 py-1 rounded-xl bg-[#2563EB] text-white font-display font-bold text-sm tracking-tight">
                Expression
              </h2>
              <button
                onClick={() => setShowAllEmotions((v) => !v)}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                {showAllEmotions ? 'Show Top 8' : 'All 16 Emotions'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(snapshots?.expressions || []).map((expr) => {
                const isSelected = config.face.emotion === expr.id;
                return (
                  <button
                    key={expr.id}
                    onClick={() => onSetEmotion(expr.id)}
                    className={`relative group flex flex-col items-center rounded-xl border p-2 transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-sky-50 border-blue-500 ring-2 ring-blue-500/20'
                        : 'bg-[#F8FBFF] hover:bg-sky-50 border-sky-100 hover:border-blue-300'
                    }`}
                  >
                    {expr.badge && (
                      <span
                        className={`absolute top-1.5 right-2 text-xs font-extrabold ${
                          expr.id === 'angry'
                            ? 'text-red-500'
                            : expr.id === 'sleepy'
                              ? 'text-sky-500'
                              : expr.id === 'confused'
                                ? 'text-red-500'
                                : 'text-amber-500'
                        }`}
                      >
                        {expr.badge}
                      </span>
                    )}
                    <div className="w-full h-24 flex items-center justify-center overflow-hidden">
                      <img
                        src={expr.url}
                        alt={expr.label}
                        className="h-full w-auto object-contain transition-transform group-hover:scale-105"
                      />
                    </div>
                    <span
                      className={`mt-1 text-xs font-semibold ${
                        isSelected ? 'text-blue-700' : 'text-slate-700'
                      }`}
                    >
                      {expr.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {showAllEmotions && (
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap gap-1.5">
                {EMOTION_PRESETS.map((e) => (
                  <button
                    key={e.id}
                    onClick={() => onSetEmotion(e.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      config.face.emotion === e.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-sky-100 hover:text-blue-700'
                    }`}
                  >
                    {e.label}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* RIGHT SIDEBAR: FEATURES + COLOR PALETTE */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            <section className="rounded-2xl bg-white border border-sky-200/90 shadow-xs p-3.5 space-y-2.5">
              <h2 className="inline-flex items-center px-4 py-1 rounded-xl bg-[#2563EB] text-white font-display font-bold text-sm tracking-tight">
                Features
              </h2>
              <ul className="space-y-2 text-xs text-slate-700">
                <li className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-amber-100 text-amber-500 flex items-center justify-center shrink-0">
                    <Star className="w-4 h-4 fill-amber-400" />
                  </span>
                  <div>
                    <p className="font-semibold text-slate-900">Stylish Design (Original)</p>
                    <p className="text-[11px] text-slate-500">Cute geometric chibi silhouette</p>
                  </div>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                    <Boxes className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="font-semibold text-slate-900">Modular Parts</p>
                    <p className="text-[11px] text-slate-500">
                      {stats.activeParts || 7} active slots · 55+ mix & match items
                    </p>
                  </div>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-sky-100 text-sky-600 flex items-center justify-center shrink-0">
                    <Feather className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="font-semibold text-slate-900">Lightweight (Optimized)</p>
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {stats.triangles.toLocaleString()} tris · {stats.materials} mats
                    </p>
                  </div>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-rose-100 text-rose-500 flex items-center justify-center shrink-0">
                    <Heart className="w-4 h-4 fill-rose-500" />
                  </span>
                  <div>
                    <p className="font-semibold text-slate-900">Cute & Friendly</p>
                    <p className="text-[11px] text-slate-500 capitalize">
                      Auto-blink, gaze tracking & {config.personality} idle
                    </p>
                  </div>
                </li>
              </ul>
            </section>

            {/* COLOR PALETTE CARD */}
            <section className="flex-1 rounded-2xl bg-white border border-sky-200/90 shadow-xs p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="inline-flex items-center px-4 py-1 rounded-xl bg-[#2563EB] text-white font-display font-bold text-sm tracking-tight">
                  Color Palette
                </h2>
                <button
                  onClick={onOpenCreator}
                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  Custom HEX
                </button>
              </div>

              {/* Active 5 color swatches */}
              <div className="grid grid-cols-5 gap-2">
                {activeSwatches.map((sw) => (
                  <div key={sw.label} className="flex flex-col items-center gap-1">
                    <div
                      className="w-full h-9 rounded-lg border border-slate-200 shadow-inner"
                      style={{ backgroundColor: sw.hex }}
                      title={`${sw.label}: ${sw.hex}`}
                    />
                    <span className="text-[10px] font-medium text-slate-500">{sw.label}</span>
                  </div>
                ))}
              </div>

              {/* Quick 1-click color theme swap */}
              <div className="pt-2 border-t border-slate-100">
                <p className="text-[11px] font-semibold text-slate-600 mb-1.5">
                  Quick Outfit Tint
                </p>
                <div className="grid grid-cols-6 gap-1.5">
                  {QUICK_PALETTES.map((pal) => (
                    <button
                      key={pal.name}
                      onClick={() => onQuickTint(pal.primary, pal.accent)}
                      className="h-7 rounded-lg border border-slate-200 hover:scale-105 transition-transform cursor-pointer flex overflow-hidden"
                      title={pal.name}
                    >
                      <span className="flex-1 h-full" style={{ backgroundColor: pal.primary }} />
                      <span className="w-2.5 h-full" style={{ backgroundColor: pal.accent }} />
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Hat / Tanpa Topi Control */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-600">
                  Pengaturan Topi
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={onRemoveHat}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      config.clothing.headwear.assetId === 'hat_none'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    Tanpa Topi
                  </button>
                  <button
                    onClick={onOpenHatEditor}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-sky-50 hover:bg-sky-100 text-blue-700 border border-sky-200 transition-colors cursor-pointer"
                  >
                    Pilih Topi
                  </button>
                </div>
              </div>
            </section>
          </div>
        </div>

        {/* BOTTOM ROW: PILIHAN KOSTUM (CURSOR SLIDE) + UKURAN RINGAN SPECS */}
        <section className="rounded-2xl bg-white border border-sky-200/90 shadow-xs p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2.5">
              <h2 className="inline-flex items-center px-4 py-1 rounded-xl bg-[#2563EB] text-white font-display font-bold text-sm tracking-tight">
                Pilihan Kostum
              </h2>
              <span className="text-xs text-slate-500 hidden sm:inline">
                Geser dengan kursor atau tombol panah untuk melihat semua karakter
              </span>
            </div>
            {(canSlideLeft || canSlideRight) && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => slidePresetsBy(-1)}
                  disabled={!canSlideLeft}
                  aria-label="Slide presets left"
                  className="p-1.5 rounded-lg border border-sky-200 bg-sky-50 text-blue-700 hover:bg-sky-100 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => slidePresetsBy(1)}
                  disabled={!canSlideRight}
                  aria-label="Slide presets right"
                  className="p-1.5 rounded-lg border border-sky-200 bg-sky-50 text-blue-700 hover:bg-sky-100 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col lg:flex-row gap-3 items-stretch">
            {/* Horizontally scrollable cursor-draggable preset track */}
            <div
              ref={presetSliderRef}
              onScroll={syncSliderArrows}
              onMouseDown={handleSliderMouseDown}
              onMouseMove={handleSliderMouseMove}
              onMouseUp={endSliderDrag}
              onMouseLeave={endSliderDrag}
              className={`flex-1 min-w-0 flex gap-3 overflow-x-auto studio-scroll pb-1.5 select-none ${
                isDraggingSlider ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            >
              {CHARACTER_PRESETS.map((preset) => {
                const isCurrent = config.characterId === preset.characterId;
                const thumb = presetThumbs[preset.characterId];
                return (
                  <button
                    key={preset.characterId}
                    type="button"
                    onClick={() => {
                      if (dragStateRef.current.dragged) {
                        dragStateRef.current.dragged = false;
                        return;
                      }
                      onLoadPreset({ ...preset, updatedAt: new Date().toISOString() });
                    }}
                    className={`w-[152px] sm:w-[164px] shrink-0 group flex flex-col items-center rounded-xl border p-2.5 transition-all ${
                      isDraggingSlider ? 'cursor-grabbing' : 'cursor-pointer'
                    } ${
                      isCurrent
                        ? 'bg-sky-50 border-blue-500 ring-2 ring-blue-500/20'
                        : 'bg-[#F8FBFF] hover:bg-sky-50 border-sky-100 hover:border-blue-300'
                    }`}
                  >
                    <div className="w-full h-36 flex items-center justify-center overflow-hidden pointer-events-none">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={preset.name}
                          draggable={false}
                          className="h-full w-auto object-contain transition-transform group-hover:scale-105"
                        />
                      ) : (
                        <div className="w-16 h-24 rounded-lg bg-sky-100" />
                      )}
                    </div>
                    <span
                      className={`mt-1.5 text-xs font-semibold text-center leading-tight ${
                        isCurrent ? 'text-blue-700' : 'text-slate-800'
                      }`}
                    >
                      {preset.name}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Ukuran Ringan Game-Ready Card */}
            <div className="lg:w-48 shrink-0 rounded-xl bg-[#F0F7FF] border border-sky-200 p-3 flex flex-col justify-between">
              <div className="space-y-2">
                <p className="font-display font-bold text-xs text-blue-700 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  Ukuran Ringan
                </p>
                <ul className="space-y-1.5 text-[11px] text-slate-700">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Model Low Poly</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Tekstur Sederhana</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Warna Cerah</span>
                  </li>
                </ul>
              </div>
              <button
                onClick={onOpenSandbox}
                className="mt-3 w-full py-1.5 rounded-lg bg-white hover:bg-blue-600 text-blue-700 hover:text-white border border-sky-200 text-[11px] font-semibold transition-colors cursor-pointer"
              >
                Test in Game
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
