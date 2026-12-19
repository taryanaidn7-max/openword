import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Cloud,
  Compass,
  Edit3,
  Globe,
  Landmark,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  CityAccessMode,
  CityVisitRequest,
  GameHUDState,
  PersonalCityMeta,
  TutorialStepItem,
} from '../game/types';
import {
  characterTemplateManager,
  SavedCharacterTemplate,
} from '../systems/CharacterTemplateManager';
import type { CharacterConfig } from '../types/character';

interface OnboardingTutorialProps {
  steps: TutorialStepItem[];
  isEn: boolean;
  onGoToTunnel: () => void;
  onSkip: () => void;
}

export const OnboardingTutorialCard: React.FC<OnboardingTutorialProps> = ({
  steps,
  isEn,
  onGoToTunnel,
  onSkip,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed left-3 top-[120px] sm:top-[132px] z-20 w-[264px] sm:w-[295px] bg-[#0b1220]/90 backdrop-blur-md border border-emerald-400/40 rounded-2xl shadow-xl overflow-hidden text-white"
    >
      <div className="px-3.5 py-2.5 bg-gradient-to-r from-emerald-600/30 to-sky-600/25 border-b border-white/10 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="flex items-center gap-2 text-left flex-1 min-w-0"
        >
          <Sparkles className="w-4 h-4 text-emerald-300 shrink-0" />
          <div className="min-w-0">
            <div className="text-[11px] font-bold tracking-wide uppercase text-emerald-200 truncate">
              {isEn ? 'Starter Guide' : 'Tutorial Awal'} ({doneCount}/{steps.length})
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 transition"
          title={isEn ? 'Skip Tutorial' : 'Lewati Tutorial'}
        >
          {isEn ? 'Skip' : 'Lewati'}
        </button>
      </div>

      {!collapsed && (
        <div className="p-3 space-y-2">
          <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 to-sky-400 transition-all duration-300"
              style={{ width: `${Math.round((doneCount / Math.max(1, steps.length)) * 100)}%` }}
            />
          </div>

          <div className="space-y-1.5">
            {steps.map((step) => (
              <div
                key={step.id}
                className={`flex items-start gap-2 text-[11px] leading-snug rounded-lg px-2 py-1.5 border ${
                  step.done
                    ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-100 line-through opacity-80'
                    : 'bg-white/5 border-white/10 text-slate-100'
                }`}
              >
                <CheckCircle2
                  className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                    step.done ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                />
                <div className="min-w-0">
                  <div className="font-semibold">{isEn ? step.titleEn : step.titleId}</div>
                  <div className="text-[10px] text-slate-300/80 no-underline">
                    {isEn ? step.descEn : step.descId}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onGoToTunnel}
            className="w-full mt-1 py-2 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-md transition active:scale-[0.98]"
          >
            <Compass className="w-3.5 h-3.5" />
            {isEn ? 'Go to Dark Valley Tunnel' : 'Ke Terowongan Lembah Gelap'}
          </button>
        </div>
      )}
    </div>
  );
};

interface TunnelPortalModalProps {
  hud: GameHUDState;
  authUser: FirebaseUser | null;
  ownCity: PersonalCityMeta | null;
  otherCities: PersonalCityMeta[];
  onlineOwnerIds: Set<string>;
  activeVisitRequest: CityVisitRequest | null;
  visitBusy: boolean;
  loading: boolean;
  isEn: boolean;
  onRefresh: () => void;
  onEnterCity: (city: PersonalCityMeta) => void;
  onRequestVisit: (city: PersonalCityMeta) => void;
  onCancelVisitRequest: (requestId: string) => void;
  onClearVisitRequest: () => void;
  onReturnAdventure: () => void;
  onBackOut: () => void;
  onSignIn: () => void;
}

export const TunnelPortalModal: React.FC<TunnelPortalModalProps> = ({
  hud,
  authUser,
  ownCity,
  otherCities,
  onlineOwnerIds,
  activeVisitRequest,
  visitBusy,
  loading,
  isEn,
  onRefresh,
  onEnterCity,
  onRequestVisit,
  onCancelVisitRequest,
  onClearVisitRequest,
  onReturnAdventure,
  onBackOut,
  onSignIn,
}) => {
  const isInPersonal = hud.worldMode === 'personal_city';
  const [citySearch, setCitySearch] = useState('');

  const q = citySearch.trim().toLowerCase();
  const filteredCities = otherCities
    .filter((city) => {
      if (!q) return true;
      return (
        city.name.toLowerCase().includes(q) ||
        city.ownerName.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const aOnline = onlineOwnerIds.has(a.ownerId) ? 0 : 1;
      const bOnline = onlineOwnerIds.has(b.ownerId) ? 0 : 1;
      if (aOnline !== bOnline) return aOnline - bOnline;
      return a.name.localeCompare(b.name);
    });

  const accessBadge = (mode: CityAccessMode) => {
    if (mode === 'public') {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
          <Globe className="w-3 h-3" /> {isEn ? 'Public' : 'Publik'}
        </span>
      );
    }
    if (mode === 'friends') {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 border border-sky-400/30">
          <Users className="w-3 h-3" /> {isEn ? 'Friends' : 'Teman'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-400/30">
        <Lock className="w-3 h-3" /> {isEn ? 'Private' : 'Privat'}
      </span>
    );
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-xl bg-[#0d1424] border border-cyan-400/35 rounded-3xl shadow-2xl overflow-hidden text-white">
        <div className="px-5 py-4 bg-gradient-to-r from-slate-900 via-cyan-950/60 to-slate-900 border-b border-white/10 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
              {isEn ? 'Dark Valley Tunnel Portal' : 'Portal Terowongan Lembah Gelap'}
            </div>
            <h2 className="text-lg font-extrabold font-display text-white mt-0.5">
              {isEn ? 'Choose Your Destination' : 'Pilih Kota Tujuan'}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-cyan-200 transition"
              title={isEn ? 'Refresh destinations' : 'Muat ulang daftar kota'}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onBackOut}
              className="p-2 rounded-xl bg-white/10 hover:bg-red-500/30 text-slate-200 transition"
              title={isEn ? 'Back out of tunnel' : 'Putar balik keluar terowongan'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[72vh] overflow-y-auto">
          {isInPersonal && (
            <div className="rounded-2xl border border-amber-400/40 bg-gradient-to-r from-amber-500/15 to-orange-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  {isEn ? 'Main Hub City' : 'Kota Utama Online'}
                </div>
                <div className="text-base font-extrabold text-white">Adventure City</div>
                <p className="text-xs text-slate-300 mt-0.5">
                  {isEn
                    ? 'Return to the main open-world hub with shops, jobs, transit, and other players.'
                    : 'Kembali ke kota utama dengan toko, pekerjaan, transportasi, dan pemain lain.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onReturnAdventure}
                className="shrink-0 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs transition shadow-lg"
              >
                {isEn ? 'Enter Adventure City' : 'Masuk Adventure City'}
              </button>
            </div>
          )}

          {/* Own Personal City */}
          {ownCity && (
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5" />
                {isEn ? 'Your Personal City Valley' : 'Kota Pribadi Milikmu'}
              </div>
              <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-base text-white">{ownCity.name}</span>
                    {accessBadge(ownCity.accessMode)}
                  </div>
                  <div className="text-xs text-slate-300">
                    {isEn ? 'Buildable Valley Land' : 'Lahan Lembah Siap Bangun'}:{' '}
                    {Math.round(ownCity.bounds.maxX - ownCity.bounds.minX)}×
                    {Math.round(ownCity.bounds.maxZ - ownCity.bounds.minZ)}m · Level {ownCity.cityLevel} ·{' '}
                    {isEn ? 'Wide 4-Car Starter Road' : 'Jalan Awal Lebar 4 Mobil'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isInPersonal && hud.activePersonalCity?.cityId === ownCity.cityId}
                  onClick={() => onEnterCity(ownCity)}
                  className="shrink-0 px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 font-extrabold text-xs transition shadow-lg"
                >
                  {isInPersonal && hud.activePersonalCity?.cityId === ownCity.cityId
                    ? isEn
                      ? 'Currently Here'
                      : 'Sedang Di Sini'
                    : isEn
                    ? 'Enter Valley'
                    : 'Masuk Kota Pribadi'}
                </button>
              </div>
            </div>
          )}

          {/* Other Players' Cities (Searchable by City Name + Visit Request Approval) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                {isEn ? 'Search Personal Cities' : 'Cari & Berkunjung ke Kota Pemain Lain'}
              </div>
              {otherCities.length > 0 && (
                <span className="text-[10px] text-slate-400">
                  {filteredCities.length} {isEn ? 'cities found' : 'kota ditemukan'}
                </span>
              )}
            </div>

            {authUser && (
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={citySearch}
                  onChange={(e) => setCitySearch(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder={
                    isEn
                      ? 'Search personal city name or owner name...'
                      : 'Cari nama kota pribadi atau nama pemilik...'
                  }
                  className="w-full pl-9 pr-8 py-2.5 rounded-xl bg-slate-950/90 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
                {citySearch && (
                  <button
                    type="button"
                    onClick={() => setCitySearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Live Visit Request Waiting / Status Banner */}
            {activeVisitRequest && activeVisitRequest.status === 'pending' && (
              <div className="rounded-2xl border border-cyan-400/50 bg-cyan-500/15 p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Loader2 className="w-4 h-4 text-cyan-300 animate-spin shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-cyan-200 truncate">
                      {isEn
                        ? `Waiting for owner confirmation (${activeVisitRequest.cityName})...`
                        : `Menunggu konfirmasi pemilik (${activeVisitRequest.cityName})...`}
                    </div>
                    <div className="text-[11px] text-slate-300">
                      {isEn
                        ? 'Owner has received your visit notification. You will enter automatically once confirmed.'
                        : 'Pemilik sudah menerima notifikasi kunjunganmu. Kamu akan otomatis masuk begitu pemilik mengkonfirmasi.'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onCancelVisitRequest(activeVisitRequest.requestId)}
                  className="shrink-0 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-rose-500/30 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'Batalkan'}
                </button>
              </div>
            )}

            {activeVisitRequest && activeVisitRequest.status === 'rejected' && (
              <div className="rounded-2xl border border-rose-400/50 bg-rose-500/15 p-3 flex items-center justify-between gap-3">
                <div className="text-xs text-rose-200">
                  {isEn
                    ? `Visit request to "${activeVisitRequest.cityName}" was declined by the owner.`
                    : `Permintaan berkunjung ke "${activeVisitRequest.cityName}" ditolak oleh pemilik kota.`}
                </div>
                <button
                  type="button"
                  onClick={onClearVisitRequest}
                  className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {!authUser ? (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-300">
                  {isEn
                    ? 'Sign in with Google to search other players’ cities, send visit requests, and save your own Personal City online.'
                    : 'Login dengan Google untuk mencari nama kota pemain lain, mengirim permintaan berkunjung, dan menyimpan Kota Pribadi secara online.'}
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="shrink-0 px-3.5 py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-xs flex items-center gap-1.5"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  {isEn ? 'Google Sign-In' : 'Login Google'}
                </button>
              </div>
            ) : loading ? (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-xs text-slate-300 text-center">
                {isEn ? 'Loading player cities from directory...' : 'Memuat daftar kota pemain dari direktori...'}
              </div>
            ) : filteredCities.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-xs text-slate-400">
                {q
                  ? isEn
                    ? `No personal city matched "${citySearch}". Ask the owner to log in once so their city is registered in the directory.`
                    : `Tidak ditemukan kota bernama "${citySearch}". Pastikan pemilik kota sudah pernah login agar kotanya terdaftar.`
                  : isEn
                  ? 'No other player cities are registered yet.'
                  : 'Belum ada kota pemain lain yang terdaftar. Ajak teman login untuk memunculkan kotanya di sini!'}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredCities.map((city) => {
                  const isCurrent = isInPersonal && hud.activePersonalCity?.cityId === city.cityId;
                  const isPendingThis =
                    activeVisitRequest?.cityId === city.cityId &&
                    activeVisitRequest?.status === 'pending';
                  const ownerOnline = onlineOwnerIds.has(city.ownerId);

                  return (
                    <div
                      key={city.cityId}
                      className="rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 p-3.5 flex items-center justify-between gap-3 transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-white truncate">{city.name}</span>
                          {accessBadge(city.accessMode)}
                          {ownerOnline && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-400/35">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                              Online
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {isEn ? 'Owner' : 'Pemilik'}: {city.ownerName} · Lv.{city.cityLevel} ·{' '}
                          {city.buildingCount} {isEn ? 'buildings' : 'bangunan'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isCurrent || visitBusy || isPendingThis}
                        onClick={() => onRequestVisit(city)}
                        className="shrink-0 px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-slate-950 font-bold text-xs transition cursor-pointer"
                      >
                        {isCurrent
                          ? isEn
                            ? 'Here'
                            : 'Di Sini'
                          : isPendingThis
                          ? isEn
                            ? 'Waiting...'
                            : 'Menunggu...'
                          : isEn
                          ? 'Visit'
                          : 'Berkunjung'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-900/90 border-t border-white/10 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-400">
            {isEn
              ? 'Tip: Drive straight through either Dark Valley Tunnel anytime to travel.'
              : 'Tips: Berkendara atau berjalan masuk ke Terowongan Lembah Gelap kapan saja untuk berpindah kota.'}
          </span>
          <button
            type="button"
            onClick={onBackOut}
            className="shrink-0 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition"
          >
            {isEn ? 'Back Out' : 'Putar Balik'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface ProfileBankModalProps {
  hud: GameHUDState;
  authUser: FirebaseUser | null;
  ownCity: PersonalCityMeta | null;
  cloudSyncStatus: string;
  isEn: boolean;
  onClose: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncNow: () => void;
  onDeposit: (amount: number) => void;
  onWithdraw: (amount: number) => void;
  onSaveCitySettings: (name: string, accessMode: CityAccessMode, allowedVisitors: string[]) => Promise<void>;
  onGoToTunnel: () => void;
  onApplyCharacterTemplate: (config: CharacterConfig) => void;
  onOpenCharacterStudio: () => void;
}

export const ProfileBankModal: React.FC<ProfileBankModalProps> = ({
  hud,
  authUser,
  ownCity,
  cloudSyncStatus,
  isEn,
  onClose,
  onSignIn,
  onSignOut,
  onSyncNow,
  onDeposit,
  onWithdraw,
  onSaveCitySettings,
  onGoToTunnel,
  onApplyCharacterTemplate,
  onOpenCharacterStudio,
}) => {
  const [bankAmount, setBankAmount] = useState('100');
  const [cityName, setCityName] = useState(ownCity?.name || 'Kota Pribadi');
  const [accessMode, setAccessMode] = useState<CityAccessMode>(ownCity?.accessMode || 'public');
  const [friendsText, setFriendsText] = useState((ownCity?.allowedVisitors || []).join(', '));
  const [savingCity, setSavingCity] = useState(false);
  const [citySavedMsg, setCitySavedMsg] = useState<string | null>(null);

  // Per-user saved character templates
  const [templates, setTemplates] = useState<SavedCharacterTemplate[]>(() =>
    characterTemplateManager.getCachedTemplates(authUser),
  );
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [templateName, setTemplateName] = useState(hud.characterConfig?.name || 'Karakter Saya');
  const [templateBusy, setTemplateBusy] = useState(false);
  const [templateMsg, setTemplateMsg] = useState<string | null>(null);
  const [renamingTplId, setRenamingTplId] = useState<string | null>(null);
  const [renameTplText, setRenameTplText] = useState('');

  useEffect(() => {
    if (ownCity) {
      setCityName(ownCity.name);
      setAccessMode(ownCity.accessMode);
      setFriendsText((ownCity.allowedVisitors || []).join(', '));
    }
  }, [ownCity]);

  useEffect(() => {
    let active = true;
    setTemplates(characterTemplateManager.getCachedTemplates(authUser));
    if (authUser?.emailVerified) {
      setLoadingTemplates(true);
      characterTemplateManager
        .listTemplates(authUser)
        .then((list) => {
          if (active) setTemplates(list);
        })
        .catch((err) => {
          console.error('[ProfileTemplates] Load failed:', err);
        })
        .finally(() => {
          if (active) setLoadingTemplates(false);
        });
    }
    const unsub = characterTemplateManager.subscribe(() => {
      if (active) setTemplates(characterTemplateManager.getCachedTemplates(authUser));
    });
    return () => {
      active = false;
      unsub();
    };
  }, [authUser]);

  const handleSaveCurrentTemplate = async () => {
    setTemplateBusy(true);
    setTemplateMsg(null);
    try {
      const cleanName = templateName.trim() || hud.characterConfig?.name || 'Karakter Saya';
      const saved = await characterTemplateManager.saveTemplate(authUser, hud.characterConfig, cleanName);
      setTemplates((prev) => [saved, ...prev.filter((t) => t.templateId !== saved.templateId)]);
      setTemplateMsg(
        isEn
          ? `Template "${saved.name}" saved to your profile!`
          : `Template "${saved.name}" tersimpan ke profil Anda!`,
      );
    } catch {
      setTemplateMsg(
        isEn ? 'Failed to save character template.' : 'Gagal menyimpan template karakter.',
      );
    } finally {
      setTemplateBusy(false);
    }
  };

  const handleRenameTemplate = async (tpl: SavedCharacterTemplate) => {
    setTemplateBusy(true);
    try {
      const updated = await characterTemplateManager.renameTemplate(
        authUser,
        tpl,
        renameTplText.trim() || tpl.name,
      );
      setTemplates((prev) => prev.map((t) => (t.templateId === tpl.templateId ? updated : t)));
      setRenamingTplId(null);
    } catch {
      setTemplateMsg(isEn ? 'Failed to rename template.' : 'Gagal mengubah nama template.');
    } finally {
      setTemplateBusy(false);
    }
  };

  const handleDeleteTemplate = async (templateId: string) => {
    setTemplateBusy(true);
    try {
      await characterTemplateManager.deleteTemplate(authUser, templateId);
      setTemplates((prev) => prev.filter((t) => t.templateId !== templateId));
    } catch {
      setTemplateMsg(isEn ? 'Failed to delete template.' : 'Gagal menghapus template.');
    } finally {
      setTemplateBusy(false);
    }
  };

  const parsedBankAmount = Math.max(0, Math.floor(Number(bankAmount) || 0));
  const xpPercent = Math.min(100, Math.round((hud.xp / Math.max(1, hud.xpToNextLevel)) * 100));

  const handleSaveCity = async () => {
    setSavingCity(true);
    setCitySavedMsg(null);
    try {
      const visitors = friendsText
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 6);
      await onSaveCitySettings(cityName, accessMode, visitors);
      setCitySavedMsg(isEn ? 'City settings saved!' : 'Pengaturan Kota Pribadi tersimpan!');
    } catch {
      setCitySavedMsg(isEn ? 'Failed to save city settings.' : 'Gagal menyimpan pengaturan kota.');
    } finally {
      setSavingCity(false);
    }
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl bg-[#0d1424] border border-white/15 rounded-3xl shadow-2xl overflow-hidden text-white">
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-950/80 via-slate-900 to-emerald-950/70 border-b border-white/10 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
              {isEn ? 'Player Profile · Bank · Personal City' : 'Profil Pemain · Bank · Kota Pribadi'}
            </div>
            <h2 className="text-lg font-extrabold font-display">
              {authUser?.displayName || (isEn ? 'Guest Explorer' : 'Penjelajah Tamu')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[76vh] overflow-y-auto">
          {/* Account & Level Card */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Cloud className="w-3.5 h-3.5 text-sky-400" />
                  {isEn ? 'Cloud Account' : 'Akun Cloud'}
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300">
                  {cloudSyncStatus}
                </span>
              </div>

              {authUser ? (
                <div className="space-y-2">
                  <div className="text-xs text-slate-300 truncate">{authUser.email || authUser.uid}</div>
                  <div className="text-[10px] text-slate-400 font-mono truncate">UID: {authUser.uid}</div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onSyncNow}
                      className="flex-1 py-2 px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-sky-200 font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {isEn ? 'Sync Cloud' : 'Simpan Cloud'}
                    </button>
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="py-2 px-3 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-400/30 text-red-200 font-bold text-xs flex items-center gap-1.5"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      {isEn ? 'Sign Out' : 'Keluar'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-slate-300">
                    {isEn
                      ? 'Sign in with Google to sync your money, level, vehicles, and Personal City online.'
                      : 'Masuk dengan Google agar uang, level, kendaraan, dan Kota Pribadi tersimpan di cloud.'}
                  </p>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="w-full py-2.5 px-3 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    {isEn ? 'Sign In with Google' : 'Masuk dengan Google'}
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Level {hud.level}
                </span>
                <span className="text-xs font-mono text-slate-300">
                  {hud.xp} / {hud.xpToNextLevel} XP
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-300"
                  style={{ width: `${xpPercent}%` }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                <div className="rounded-xl bg-slate-900/70 border border-white/10 p-2.5">
                  <div className="text-[10px] text-slate-400">{isEn ? 'Vehicles Owned' : 'Kendaraan'}</div>
                  <div className="text-sm font-extrabold text-white">{hud.ownedVehicles.length}</div>
                </div>
                <div className="rounded-xl bg-slate-900/70 border border-white/10 p-2.5">
                  <div className="text-[10px] text-slate-400">{isEn ? 'Current Map' : 'Lokasi Dunia'}</div>
                  <div className="text-sm font-extrabold text-emerald-300 truncate">
                    {hud.worldMode === 'personal_city' ? hud.activePersonalCity?.name || 'Kota Pribadi' : 'Adventure City'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Saved Character Templates (Per-User Profile) */}
          <div className="rounded-2xl bg-gradient-to-br from-indigo-950/55 to-slate-900/90 border border-indigo-400/30 p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4" />
                {isEn
                  ? `My Character Templates (${templates.length})`
                  : `Template Karakter Profil (${templates.length})`}
              </span>
              <button
                type="button"
                onClick={onOpenCharacterStudio}
                className="px-3 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/30 text-indigo-200 font-bold text-[11px] flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {isEn ? 'Open Character Studio' : 'Buka Studio Karakter'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                maxLength={64}
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder={isEn ? 'Template name...' : 'Nama template karakter...'}
                className="flex-1 min-w-44 px-3 py-2 rounded-xl bg-slate-950/90 border border-white/15 text-xs text-white focus:outline-none focus:border-indigo-400"
              />
              <button
                type="button"
                disabled={templateBusy}
                onClick={() => void handleSaveCurrentTemplate()}
                className="px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-45 text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                {templateBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                {isEn ? 'Save Active Character' : 'Simpan Karakter Aktif'}
              </button>
            </div>

            {templateMsg && (
              <div className="text-[11px] text-emerald-300 font-medium">{templateMsg}</div>
            )}

            {loadingTemplates ? (
              <div className="py-4 flex items-center justify-center gap-2 text-xs text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                {isEn ? 'Loading saved templates...' : 'Memuat template tersimpan...'}
              </div>
            ) : templates.length === 0 ? (
              <div className="rounded-xl bg-slate-950/50 border border-dashed border-white/15 p-3 text-xs text-slate-400 text-center">
                {isEn
                  ? 'No character templates saved to this profile yet. Customize your character in Studio or click Save Active Character above.'
                  : 'Belum ada template karakter tersimpan di profil ini. Buat di Studio Karakter atau klik Simpan Karakter Aktif di atas.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                {templates.map((tpl) => (
                  <div
                    key={tpl.templateId}
                    className="rounded-xl bg-slate-950/75 border border-white/10 p-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      {renamingTplId === tpl.templateId ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            maxLength={64}
                            value={renameTplText}
                            onChange={(e) => setRenameTplText(e.target.value)}
                            className="w-full px-2 py-1 rounded bg-slate-900 border border-indigo-400 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => void handleRenameTemplate(tpl)}
                            className="px-2 py-1 rounded bg-indigo-500 text-white text-[11px] font-bold cursor-pointer"
                          >
                            OK
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="text-xs font-bold text-white truncate">{tpl.name}</div>
                          <div className="text-[10px] text-slate-400 capitalize truncate">
                            {tpl.baseModel} · {tpl.personality} · {tpl.emotion.replace('_', ' ')}
                          </div>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onApplyCharacterTemplate(tpl.config)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] cursor-pointer"
                      >
                        {isEn ? 'Wear' : 'Pakai'}
                      </button>
                      <button
                        type="button"
                        disabled={templateBusy}
                        onClick={() => {
                          setRenamingTplId(tpl.templateId);
                          setRenameTplText(tpl.name);
                        }}
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 cursor-pointer"
                        title={isEn ? 'Rename' : 'Ubah Nama'}
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={templateBusy}
                        onClick={() => void handleDeleteTemplate(tpl.templateId)}
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-red-500/25 text-slate-300 hover:text-red-300 cursor-pointer"
                        title={isEn ? 'Delete' : 'Hapus'}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Cash & Bank System */}
          <div className="rounded-2xl bg-gradient-to-br from-emerald-950/50 to-slate-900/90 border border-emerald-400/30 p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                <Landmark className="w-4 h-4" />
                {isEn ? 'City Bank Account (TAR)' : 'Rekening Bank Kota (TAR)'}
              </span>
              <div className="flex items-center gap-3 text-xs font-mono">
                <span className="flex items-center gap-1 text-amber-300">
                  <Wallet className="w-3.5 h-3.5" /> {isEn ? 'Cash' : 'Tunai'}: {hud.money}$T
                </span>
                <span className="flex items-center gap-1 text-emerald-300">
                  <Landmark className="w-3.5 h-3.5" /> Bank: {hud.bankBalance}$T
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min={10}
                step={50}
                value={bankAmount}
                onChange={(e) => setBankAmount(e.target.value)}
                className="w-28 px-3 py-2 rounded-xl bg-slate-950/90 border border-white/15 text-sm font-mono text-white focus:outline-none focus:border-emerald-400"
              />
              <button
                type="button"
                disabled={parsedBankAmount <= 0 || parsedBankAmount > hud.money}
                onClick={() => onDeposit(parsedBankAmount)}
                className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold text-xs transition"
              >
                {isEn ? 'Deposit' : 'Setor ke Bank'}
              </button>
              <button
                type="button"
                disabled={parsedBankAmount <= 0 || parsedBankAmount > hud.bankBalance}
                onClick={() => onWithdraw(parsedBankAmount)}
                className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-bold text-xs transition"
              >
                {isEn ? 'Withdraw' : 'Tarik Tunai'}
              </button>
            </div>
          </div>

          {/* Personal City Settings & Access Control */}
          <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <Shield className="w-4 h-4" />
                {isEn ? 'Personal City Permissions' : 'Pengaturan & Izin Kota Pribadi'}
              </span>
              <button
                type="button"
                onClick={onGoToTunnel}
                className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/30 text-cyan-200 font-bold text-[11px] flex items-center gap-1.5"
              >
                <MapPin className="w-3.5 h-3.5" />
                {isEn ? 'Go to Dark Valley Tunnel' : 'Menuju Terowongan Lembah'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  {isEn ? 'City Name' : 'Nama Kota Pribadi'}
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={cityName}
                  onChange={(e) => setCityName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-white/15 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  {isEn ? 'Who can enter via Tunnel?' : 'Izin Masuk via Terowongan'}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['public', 'friends', 'private'] as CityAccessMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setAccessMode(mode)}
                      className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition ${
                        accessMode === mode
                          ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                          : 'bg-slate-900 text-slate-300 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      {mode === 'public'
                        ? isEn
                          ? 'Public'
                          : 'Publik'
                        : mode === 'friends'
                        ? isEn
                          ? 'Friends'
                          : 'Teman'
                        : isEn
                        ? 'Private'
                        : 'Privat'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {accessMode === 'friends' && (
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  {isEn
                    ? 'Allowed Friend UIDs (comma separated)'
                    : 'UID Teman yang Diizinkan (pisahkan dengan koma)'}
                </label>
                <input
                  type="text"
                  value={friendsText}
                  onChange={(e) => setFriendsText(e.target.value)}
                  placeholder="uidTeman1, uidTeman2"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-white/15 text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-emerald-300">{citySavedMsg || ''}</span>
              <button
                type="button"
                disabled={savingCity || !authUser}
                onClick={handleSaveCity}
                className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-45 text-slate-950 font-extrabold text-xs transition"
              >
                {savingCity
                  ? isEn
                    ? 'Saving...'
                    : 'Menyimpan...'
                  : isEn
                  ? 'Save City Settings'
                  : 'Simpan Pengaturan Kota'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
