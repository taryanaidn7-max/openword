import React, { useRef, useState } from 'react';
import {
  Cloud,
  Copy,
  Download,
  Edit3,
  FolderOpen,
  HardDrive,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { exportCharacterJSON } from '@/src/engine/characterApi';
import { validateCharacterJSON } from '@/src/storage/studioStorage';
import { CharacterConfig } from '@/src/types/character';

interface SaveLoadModalProps {
  currentConfig: CharacterConfig;
  savedCharacters: CharacterConfig[];
  builtInPresets?: CharacterConfig[];
  isCloudProfile?: boolean;
  profileLabel?: string;
  loadingTemplates?: boolean;
  savingBusy?: boolean;
  onSaveCurrent: (name: string) => void | Promise<void>;
  onLoadCharacter: (config: CharacterConfig) => void;
  onDuplicateCharacter: (id: string) => void | Promise<void>;
  onRenameCharacter: (id: string, nextName: string) => void | Promise<void>;
  onDeleteCharacter: (id: string) => void | Promise<void>;
  onImportCharacter: (config: CharacterConfig) => void;
  onClose: () => void;
}

export const SaveLoadModal: React.FC<SaveLoadModalProps> = ({
  currentConfig,
  savedCharacters,
  builtInPresets = [],
  isCloudProfile = false,
  profileLabel,
  loadingTemplates = false,
  savingBusy = false,
  onSaveCurrent,
  onLoadCharacter,
  onDuplicateCharacter,
  onRenameCharacter,
  onDeleteCharacter,
  onImportCharacter,
  onClose,
}) => {
  const [saveName, setSaveName] = useState(currentConfig.name || 'Karakter Saya');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [listTab, setListTab] = useState<'profile' | 'presets'>('profile');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = validateCharacterJSON(parsed);
      if (!res.valid || !res.config) {
        setMsg({ type: 'err', text: res.error || 'JSON Karakter tidak valid.' });
        return;
      }
      onImportCharacter(res.config);
      setMsg({ type: 'ok', text: `Memuat karakter "${res.config.name}" dari JSON.` });
    } catch {
      setMsg({ type: 'err', text: 'Gagal membaca file JSON.' });
    }
  };

  const handleSaveClick = async () => {
    const clean = saveName.trim() || 'Karakter Saya';
    try {
      await onSaveCurrent(clean);
      setListTab('profile');
      setMsg({
        type: 'ok',
        text: isCloudProfile
          ? `Template "${clean}" tersimpan ke profil Cloud Anda.`
          : `Template "${clean}" tersimpan ke profil lokal.`,
      });
    } catch {
      setMsg({ type: 'err', text: 'Gagal menyimpan template karakter.' });
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-slate-900/45 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Template Karakter Profil
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md border ${
                  isCloudProfile
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                {isCloudProfile ? (
                  <>
                    <Cloud className="w-3 h-3" />
                    {profileLabel ? `Profil: ${profileLabel}` : 'Tersimpan di Cloud'}
                  </>
                ) : (
                  <>
                    <HardDrive className="w-3 h-3" />
                    Profil Tamu (Lokal)
                  </>
                )}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {isCloudProfile
                ? 'Semua template karakter yang Anda simpan terikat khusus ke akun profil Anda dan tersinkron di cloud.'
                : 'Simpan, muat, duplikat, ubah nama, atau impor/ekspor template karakter. Masuk Google untuk sinkronisasi cloud.'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {msg && (
          <div
            className={`px-5 py-2 text-xs font-medium border-b ${
              msg.type === 'ok'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            {msg.text}
          </div>
        )}

        {/* Save Bar */}
        <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            maxLength={64}
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            placeholder="Nama template karakter..."
            className="flex-1 min-w-48 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
          />
          <button
            disabled={savingBusy}
            onClick={() => void handleSaveClick()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
          >
            {savingBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Simpan ke Profil
          </button>
          <button
            onClick={() => exportCharacterJSON(currentConfig)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-800 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" onChange={handleImport} className="hidden" />
          <button
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-800 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import JSON
          </button>
        </div>

        {/* Saved List + Live JSON Preview */}
        <div className="flex-1 grid grid-cols-1 md:grid-cols-2 min-h-0">
          <div className="overflow-y-auto studio-scroll p-4 space-y-2.5 border-r border-slate-200">
            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                onClick={() => setListTab('profile')}
                className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  listTab === 'profile'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Template Saya ({savedCharacters.length})
              </button>
              {builtInPresets.length > 0 && (
                <button
                  onClick={() => setListTab('presets')}
                  className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    listTab === 'presets'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Preset Bawaan ({builtInPresets.length})
                </button>
              )}
            </div>

            {listTab === 'profile' ? (
              loadingTemplates ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  Memuat template profil...
                </div>
              ) : savedCharacters.length === 0 ? (
                <div className="py-8 px-4 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700">
                    Belum ada template tersimpan di profil ini
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Ketik nama di atas lalu klik <strong>Simpan ke Profil</strong> untuk menyimpan karakter yang sudah Anda buat.
                  </p>
                </div>
              ) : (
                savedCharacters.map((c) => (
                  <div
                    key={c.characterId}
                    className="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      {renamingId === c.characterId ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={64}
                            value={renameText}
                            onChange={(e) => setRenameText(e.target.value)}
                            className="px-2 py-1 text-xs border border-blue-400 rounded w-full"
                          />
                          <button
                            onClick={async () => {
                              await onRenameCharacter(c.characterId, renameText.trim() || c.name);
                              setRenamingId(null);
                            }}
                            className="px-2 py-1 text-xs bg-slate-900 text-white rounded cursor-pointer"
                          >
                            OK
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="text-sm font-semibold text-slate-900 truncate">{c.name}</div>
                          <div className="text-[11px] text-slate-500 capitalize truncate">
                            {c.baseModel} · {c.personality} · {c.face.emotion.replace('_', ' ')}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => {
                          onLoadCharacter(c);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
                        title="Pakai template ini"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        Pakai
                      </button>
                      <button
                        disabled={savingBusy}
                        onClick={() => void onDuplicateCharacter(c.characterId)}
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer disabled:opacity-40"
                        title="Duplikat"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        disabled={savingBusy}
                        onClick={() => {
                          setRenamingId(c.characterId);
                          setRenameText(c.name);
                        }}
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer disabled:opacity-40"
                        title="Ubah Nama"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        disabled={savingBusy}
                        onClick={() => void onDeleteCharacter(c.characterId)}
                        className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-40"
                        title="Hapus"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )
            ) : (
              builtInPresets.map((c) => (
                <div
                  key={c.characterId}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-slate-900 truncate">{c.name}</div>
                    <div className="text-[11px] text-slate-500 capitalize truncate">
                      {c.baseModel} · {c.personality} · {c.face.emotion.replace('_', ' ')}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      onLoadCharacter(c);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Pakai
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Live JSON Output */}
          <div className="overflow-y-auto studio-scroll p-4 bg-slate-50">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-700">Active Character JSON Configuration</h3>
              <span className="text-[11px] font-mono text-slate-500">{currentConfig.characterId}</span>
            </div>
            <pre className="text-[11px] font-mono text-slate-700 bg-white border border-slate-200 rounded-xl p-3 overflow-x-auto leading-relaxed">
              {JSON.stringify(
                {
                  characterId: currentConfig.characterId,
                  name: currentConfig.name,
                  baseModel: currentConfig.baseModel,
                  personality: currentConfig.personality,
                  mood: currentConfig.mood,
                  face: currentConfig.face,
                  hair: { assetId: currentConfig.hair.assetId, color: currentConfig.hair.colors.primary },
                  clothing: {
                    headwear: currentConfig.clothing.headwear.assetId,
                    top: currentConfig.clothing.top.assetId,
                    bottom: currentConfig.clothing.bottom.assetId,
                    shoes: currentConfig.clothing.shoes.assetId,
                  },
                  accessories: currentConfig.accessories,
                  specialItems: currentConfig.specialItems,
                  signature: currentConfig.signature.assetId,
                },
                null,
                2,
              )}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
