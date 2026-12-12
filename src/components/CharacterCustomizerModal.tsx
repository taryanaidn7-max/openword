import React, { useState } from 'react';
import { Move, RotateCcw, RotateCw, Shuffle, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  BackGraphicId,
  CharacterAppearance,
  FaceEmojiId,
  HairStyleId,
  PantsStyleId,
  ShirtPatternId,
  ShoeStyleId,
} from '../game/types';

interface CharacterCustomizerModalProps {
  character: CharacterAppearance;
  onUpdate: (partial: Partial<CharacterAppearance>) => void;
  onRandomize: () => void;
  onSetFacing: (facing: 'front' | 'back' | 'reset') => void;
  onSetControlMode: (mode: 'rotate' | 'pan') => void;
  onZoom: (factor: number) => void;
  onClose: () => void;
}

type CustomTab = 'hair' | 'face' | 'shirt' | 'pants' | 'shoes';

const HAIR_OPTIONS: { id: HairStyleId; label: string; icon: string }[] = [
  { id: 'bald', label: 'Botak', icon: '🥚' },
  { id: 'short_neat', label: 'Rapi Pendek', icon: '🧑' },
  { id: 'spiky', label: 'Spike Anime', icon: '⚡' },
  { id: 'messy', label: 'Acak Keren', icon: '🌀' },
  { id: 'curtain', label: 'Belah Tengah', icon: '🌊' },
  { id: 'side_swept', label: 'Poni Samping', icon: '💨' },
  { id: 'samurai_bun', label: 'Cepol Samurai', icon: '🥷' },
  { id: 'pompadour', label: 'Jambul', icon: '🎸' },
  { id: 'mohawk', label: 'Mohawk', icon: '🔥' },
  { id: 'bob', label: 'Bob Sebahu', icon: '👩' },
  { id: 'long_wavy', label: 'Panjang', icon: '✨' },
  { id: 'ponytail', label: 'Kuncir Kuda', icon: '🎀' },
  { id: 'twin_tails', label: 'Kuncir Dua', icon: '💫' },
  { id: 'afro', label: 'Kribo / Afro', icon: '☁️' },
  { id: 'cap_forward', label: 'Topi Depan', icon: '🧢' },
  { id: 'cap_backward', label: 'Topi Terbalik', icon: '🔄' },
  { id: 'beanie', label: 'Kupluk', icon: '🧶' },
  { id: 'bucket_hat', label: 'Topi Rimba', icon: '👒' },
  { id: 'cowboy', label: 'Topi Koboi', icon: '🤠' },
  { id: 'crown', label: 'Mahkota', icon: '👑' },
  { id: 'headphones', label: 'Headphone', icon: '🎧' },
];

const FACE_EMOJIS: FaceEmojiId[] = [
  '😀', '😎', '😁', '🥳', '😜',
  '🤩', '😇', '😏', '😡', '🥶',
  '🤠', '🤓', '😴', '🤖', '👾',
  '🦊', '🐱', '🐶', '😈', '🥺',
];

const SHIRT_PATTERNS: { id: ShirtPatternId; label: string }[] = [
  { id: 'solid', label: 'Polos' },
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'jacket', label: 'Jaket' },
  { id: 'jersey', label: 'Jersey' },
  { id: 'tuxedo', label: 'Jas Dasi' },
  { id: 'stripes_h', label: 'Garis Horizontal' },
  { id: 'stripes_v', label: 'Garis Vertikal' },
  { id: 'checker', label: 'Kotak-Kotak' },
  { id: 'camo', label: 'Loreng' },
  { id: 'gradient', label: 'Gradasi' },
];

const BACK_GRAPHICS: { id: BackGraphicId; label: string }[] = [
  { id: 'none', label: 'Polos' },
  { id: '⚡', label: 'Petir' },
  { id: '🔥', label: 'Api' },
  { id: '⭐', label: 'Bintang' },
  { id: '👑', label: 'Mahkota' },
  { id: '🐉', label: 'Naga' },
  { id: '💀', label: 'Tengkorak' },
  { id: '❤️', label: 'Hati' },
  { id: '🚀', label: 'Roket' },
  { id: '🎮', label: 'Game' },
  { id: '⚽', label: 'Bola' },
  { id: '🦋', label: 'Kupu' },
  { id: '🌸', label: 'Sakura' },
  { id: '💎', label: 'Berlian' },
  { id: '🛡️', label: 'Perisai' },
  { id: '🎵', label: 'Musik' },
  { id: '☀️', label: 'Surya' },
  { id: '🌙', label: 'Bulan' },
  { id: '88', label: 'No. 88' },
  { id: '99', label: 'No. 99' },
  { id: 'PRO', label: 'PRO' },
  { id: 'VIP', label: 'VIP' },
];

const PANTS_OPTIONS: { id: PantsStyleId; label: string }[] = [
  { id: 'jeans', label: 'Jeans Panjang' },
  { id: 'cargo', label: 'Cargo Saku' },
  { id: 'shorts', label: 'Celana Pendek' },
  { id: 'sport_stripe', label: 'Training Garis' },
  { id: 'camo', label: 'Loreng Army' },
  { id: 'formal', label: 'Celana Bahan' },
];

const SHOE_OPTIONS: { id: ShoeStyleId; label: string }[] = [
  { id: 'sneakers', label: 'Sneakers' },
  { id: 'boots', label: 'Boots Tinggi' },
  { id: 'sport_neon', label: 'Lari Neon' },
  { id: 'checker_skate', label: 'Skate Kotak' },
  { id: 'sandals', label: 'Sandal Pantai' },
  { id: 'loafers', label: 'Pantofel' },
];

const COLOR_SWATCHES: number[] = [
  0x2563eb, 0x0ea5e9, 0x06b6d4, 0x10b981, 0x84cc16, 0xfacc15,
  0xf59e0b, 0xf97316, 0xef4444, 0xec4899, 0x8b5cf6, 0x0f172a,
  0x334155, 0x64748b, 0x78350f, 0xf8fafc,
];

const SKIN_SWATCHES: number[] = [
  0xfcd34d, 0xfde68a, 0xffedd5, 0xfdba74, 0xd97706, 0x92400e, 0xf8fafc, 0x93c5fd,
];

function ColorRow({
  label,
  value,
  swatches,
  onChange,
}: {
  label: string;
  value: number;
  swatches: number[];
  onChange: (c: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-semibold text-slate-300">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {swatches.map((hex) => {
          const cssHex = `#${hex.toString(16).padStart(6, '0')}`;
          const active = value === hex;
          return (
            <button
              key={hex}
              type="button"
              onClick={() => onChange(hex)}
              style={{ backgroundColor: cssHex }}
              className={`w-6 h-6 rounded-lg border-2 transition-transform cursor-pointer ${
                active ? 'border-amber-400 scale-110 ring-2 ring-amber-400/50' : 'border-white/25'
              }`}
              aria-label={cssHex}
            />
          );
        })}
      </div>
    </div>
  );
}

export default function CharacterCustomizerModal({
  character,
  onUpdate,
  onRandomize,
  onSetFacing,
  onSetControlMode,
  onZoom,
  onClose,
}: CharacterCustomizerModalProps) {
  const [tab, setTab] = useState<CustomTab>('hair');
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [controlMode, setControlMode] = useState<'rotate' | 'pan'>('rotate');

  const toggleFacing = (dir: 'front' | 'back') => {
    setFacing(dir);
    onSetFacing(dir);
  };

  const handleModeChange = (mode: 'rotate' | 'pan') => {
    setControlMode(mode);
    onSetControlMode(mode);
  };

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-end md:flex-row md:justify-end">
      {/* Studio Viewport Overlay Controls (Top-Left of open Studio Stage) */}
      <div className="pointer-events-none p-3 md:p-4 flex-1 flex flex-col items-start justify-between">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 bg-[#090d16]/90 border border-white/15 rounded-xl p-1.5 shadow-xl">
          <span className="px-2 py-1 text-[11px] font-bold font-display text-amber-400 tracking-wide">
            STUDIO KARAKTER
          </span>
          <div className="w-px h-4 bg-white/15" />
          <button
            type="button"
            onClick={() => handleModeChange('rotate')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              controlMode === 'rotate'
                ? 'bg-amber-400 text-slate-950 font-bold'
                : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Putar</span>
          </button>
          <button
            type="button"
            onClick={() => handleModeChange('pan')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              controlMode === 'pan'
                ? 'bg-sky-400 text-slate-950 font-bold'
                : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <Move className="w-3.5 h-3.5" />
            <span>Geser (Pan)</span>
          </button>
          <div className="w-px h-4 bg-white/15" />
          <button
            type="button"
            onClick={() => onZoom(0.78)}
            aria-label="Zoom In"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onZoom(1.25)}
            aria-label="Zoom Out"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setFacing('front');
              onSetFacing('reset');
            }}
            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Full Body</span>
          </button>
        </div>

        <div className="hidden md:block bg-[#090d16]/80 border border-white/10 rounded-lg px-2.5 py-1 text-[11px] text-slate-300">
          Seret: Putar · Scroll / Cubit: Zoom · Klik Kanan / Mode Geser: Pan
        </div>
      </div>

      {/* Customizer Drawer (Bottom sheet on mobile, Right drawer on desktop) */}
      <div className="pointer-events-auto w-full md:w-[430px] h-[52vh] md:h-full bg-[#0f172a]/96 border-t md:border-t-0 md:border-l border-white/15 flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 className="text-sm md:text-base font-bold font-display text-white">
              Kustomisasi Karakter
            </h2>
            <p className="text-[11px] text-slate-400">
              Rambut Anime, Wajah, Baju, Belakang, Celana & Sepatu
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => toggleFacing(facing === 'front' ? 'back' : 'front')}
              className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 border border-sky-400/50 text-sky-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-sky-500/30"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>{facing === 'front' ? 'Belakang' : 'Depan'}</span>
            </button>
            <button
              type="button"
              onClick={onRandomize}
              className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Acak</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="px-3 py-2 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto shrink-0 bg-[#090d16]">
          {(
            [
              { id: 'hair', label: 'Rambut & Topi' },
              { id: 'face', label: 'Wajah Emoji' },
              { id: 'shirt', label: 'Baju & Belakang' },
              { id: 'pants', label: 'Celana' },
              { id: 'shoes', label: 'Sepatu' },
            ] as { id: CustomTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                if (t.id !== 'shirt') toggleFacing('front');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                tab === t.id
                  ? 'bg-amber-400 text-slate-950 font-bold'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {tab === 'hair' && (
            <>
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-300">
                  Pilih Gaya Rambut & Topi ({HAIR_OPTIONS.length} Model)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {HAIR_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdate({ hairStyle: opt.id })}
                      className={`p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                        character.hairStyle === opt.id
                          ? 'bg-amber-400/20 border-amber-400 text-white'
                          : 'bg-[#090d16] border-white/10 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      <div className="text-lg leading-none">{opt.icon}</div>
                      <div className="text-[11px] font-semibold mt-1 truncate">{opt.label}</div>
                    </button>
                  ))}
                </div>
              </div>
              <ColorRow
                label="Warna Rambut / Topi"
                value={character.hairColor}
                swatches={COLOR_SWATCHES}
                onChange={(c) => onUpdate({ hairColor: c })}
              />
              <ColorRow
                label="Warna Kulit Karakter"
                value={character.skinColor}
                swatches={SKIN_SWATCHES}
                onChange={(c) => onUpdate({ skinColor: c })}
              />
            </>
          )}

          {tab === 'face' && (
            <>
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-300">
                  Pilih Wajah Emoji ({FACE_EMOJIS.length} Ekspresi)
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {FACE_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        toggleFacing('front');
                        onUpdate({ faceEmoji: emoji });
                      }}
                      className={`h-12 rounded-xl border text-2xl flex items-center justify-center cursor-pointer transition-transform ${
                        character.faceEmoji === emoji
                          ? 'bg-amber-400/25 border-amber-400 scale-105'
                          : 'bg-[#090d16] border-white/10 hover:border-white/30'
                      }`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
              <ColorRow
                label="Warna Kulit Kepala & Tangan"
                value={character.skinColor}
                swatches={SKIN_SWATCHES}
                onChange={(c) => onUpdate({ skinColor: c })}
              />
            </>
          )}

          {tab === 'shirt' && (
            <>
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-300">
                  Motif Baju ({SHIRT_PATTERNS.length} Motif)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {SHIRT_PATTERNS.map((pat) => (
                    <button
                      key={pat.id}
                      type="button"
                      onClick={() => onUpdate({ shirtPattern: pat.id })}
                      className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer text-left ${
                        character.shirtPattern === pat.id
                          ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                          : 'bg-[#090d16] border-white/10 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      {pat.label}
                    </button>
                  ))}
                </div>
              </div>

              <ColorRow
                label="Warna Utama Baju"
                value={character.shirtColor}
                swatches={COLOR_SWATCHES}
                onChange={(c) => onUpdate({ shirtColor: c })}
              />

              <ColorRow
                label="Warna Motif / Aksen Baju"
                value={character.shirtAccentColor}
                swatches={COLOR_SWATCHES}
                onChange={(c) => onUpdate({ shirtAccentColor: c })}
              />

              <div className="space-y-1.5 pt-2 border-t border-white/10">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-emerald-300">
                    Gambar / Simbol Baju Bagian Belakang ({BACK_GRAPHICS.length} Pilihan)
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleFacing('back')}
                    className="text-[10px] font-bold text-sky-300 underline cursor-pointer"
                  >
                    Putar Belakang
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {BACK_GRAPHICS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        toggleFacing('back');
                        onUpdate({ backGraphic: g.id });
                      }}
                      className={`p-2 rounded-xl border text-center cursor-pointer ${
                        character.backGraphic === g.id
                          ? 'bg-emerald-500/20 border-emerald-400 text-white'
                          : 'bg-[#090d16] border-white/10 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      <div className="text-base font-bold leading-tight">
                        {g.id === 'none' ? '∅' : g.id}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">{g.label}</div>
                    </button>
                  ))}
                </div>
              </div>

              <ColorRow
                label="Warna Bingkai / Teks Simbol Belakang"
                value={character.backGraphicColor}
                swatches={COLOR_SWATCHES}
                onChange={(c) => {
                  toggleFacing('back');
                  onUpdate({ backGraphicColor: c });
                }}
              />
            </>
          )}

          {tab === 'pants' && (
            <>
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-300">
                  Model Celana ({PANTS_OPTIONS.length} Model)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {PANTS_OPTIONS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onUpdate({ pantsStyle: p.id })}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer text-left ${
                        character.pantsStyle === p.id
                          ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                          : 'bg-[#090d16] border-white/10 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <ColorRow
                label="Warna Celana"
                value={character.pantsColor}
                swatches={COLOR_SWATCHES}
                onChange={(c) => onUpdate({ pantsColor: c })}
              />
            </>
          )}

          {tab === 'shoes' && (
            <>
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-300">
                  Model Sepatu ({SHOE_OPTIONS.length} Model)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {SHOE_OPTIONS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onUpdate({ shoeStyle: s.id })}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer text-left ${
                        character.shoeStyle === s.id
                          ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                          : 'bg-[#090d16] border-white/10 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
              <ColorRow
                label="Warna Sepatu"
                value={character.shoeColor}
                swatches={COLOR_SWATCHES}
                onChange={(c) => onUpdate({ shoeColor: c })}
              />
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-white/10 bg-[#090d16] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
          >
            Simpan & Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
