import React, { useState } from 'react';
import {
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Coffee,
  Coins,
  Fish,
  Flame,
  Gift,
  Hammer,
  Home,
  Navigation,
  Package,
  RefreshCw,
  Rocket,
  Shield,
  Sparkles,
  Sprout,
  Timer,
  Truck,
  UserCheck,
  Utensils,
  Warehouse,
  X,
  Zap,
} from 'lucide-react';
import {
  GameHUDState,
  JobCategory,
  JobScope,
  PROPERTY_CATALOG,
  PropertyKind,
} from '../game/types';

export interface JobNavTargetPayload {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  color: string;
}

interface IncomingJobOfferBannerProps {
  offer: NonNullable<GameHUDState['pendingJobOffer']>;
  onAccept: () => void;
  onAcceptAndGuide?: () => void;
  onNext: () => void;
  onDismiss: () => void;
}

const JOB_KIND_META: Record<
  JobCategory,
  { label: string; colorClass: string }
> = {
  parcel: { label: 'Kurir Barang', colorClass: 'bg-sky-500/20 text-sky-300 border-sky-400/40' },
  passenger: { label: 'Driver Penumpang', colorClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/40' },
  food_shop: { label: 'Antar Makanan', colorClass: 'bg-pink-500/20 text-pink-300 border-pink-400/40' },
  fresh_fish: { label: 'Antar Ikan Segar', colorClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40' },
  clean_house: { label: 'Jasa Bersih Rumah', colorClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' },
  repair_house: { label: 'Jasa Perbaiki Rumah', colorClass: 'bg-amber-500/20 text-amber-300 border-amber-400/40' },
  farm_supply: { label: 'Kirim Pupuk & Bibit', colorClass: 'bg-lime-500/20 text-lime-300 border-lime-400/40' },
  farm_harvest: { label: 'Angkut Hasil Tani', colorClass: 'bg-yellow-500/20 text-yellow-300 border-yellow-400/40' },
};

export const IncomingJobOfferBanner: React.FC<IncomingJobOfferBannerProps> = ({
  offer,
  onAccept,
  onAcceptAndGuide,
  onNext,
  onDismiss,
}) => {
  const kindMeta = JOB_KIND_META[offer.jobKind];
  const isInterCity = offer.scope === 'inter_city';

  return (
    <div className="fixed bottom-24 sm:bottom-6 left-1/2 -translate-x-1/2 z-30 w-[calc(100vw-24px)] max-w-md bg-[#0b1220]/95 border border-emerald-400/50 rounded-2xl p-4 shadow-2xl">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-2 py-0.5 rounded-md bg-emerald-500 text-slate-950 font-extrabold text-[10px] tracking-wide uppercase">
            Order Masuk
          </span>
          <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${kindMeta.colorClass}`}>
            {kindMeta.label}
          </span>
          <span
            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
              isInterCity
                ? 'bg-violet-500/20 border-violet-400/40 text-violet-200'
                : 'bg-slate-800 border-white/15 text-slate-200'
            }`}
          >
            {offer.cityLabel}
          </span>
        </div>
        <button
          onClick={onDismiss}
          className="p-1 rounded-lg bg-slate-800/80 text-slate-400 hover:text-white cursor-pointer shrink-0"
          title="Tutup notifikasi"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="mt-2 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-white leading-snug">{offer.title}</h3>
        <span className="font-mono-num font-extrabold text-emerald-400 text-base shrink-0">
          +{offer.reward}$T
        </span>
      </div>

      <p className="text-xs text-slate-300 mt-1 leading-relaxed">{offer.hintId}</p>

      <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px] bg-[#060a13] border border-white/10 rounded-xl p-2">
        <div className="truncate">
          <span className="text-slate-400 block text-[10px]">Lokasi Awal / Beli:</span>
          <span className="text-white font-semibold">{offer.pickupLabel}</span>
        </div>
        <div className="truncate">
          <span className="text-slate-400 block text-[10px]">Tujuan Pengantaran:</span>
          <span className="text-amber-300 font-semibold">{offer.dropoffLabel}</span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          onClick={onAccept}
          className="flex-1 py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition-colors cursor-pointer"
        >
          Terima Tugas (+{offer.reward}$T)
        </button>
        {onAcceptAndGuide && (
          <button
            onClick={onAcceptAndGuide}
            className="py-2 px-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs transition-colors flex items-center gap-1 cursor-pointer"
            title="Terima tugas dan langsung nyalakan garis navigasi jalan di peta kecil"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>Pandu</span>
          </button>
        )}
        <button
          onClick={onNext}
          className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-semibold text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Order Lain</span>
        </button>
      </div>
    </div>
  );
};

export const ServiceTaskOverlay: React.FC<{
  task: NonNullable<GameHUDState['activeServiceTask']>;
}> = ({ task }) => {
  const pct = Math.min(100, Math.round(task.progress * 100));
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/45 pointer-events-none p-4">
      <div className="bg-[#090d16]/95 border border-emerald-400/50 rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
              {task.mode === 'repair_house' ? (
                <Hammer className="w-5 h-5 text-amber-400 animate-bounce" />
              ) : (
                <Sparkles className="w-5 h-5 text-emerald-400 animate-pulse" />
              )}
            </div>
            <div>
              <div className="text-sm font-bold text-white">{task.title}</div>
              <div className="text-[11px] text-slate-400">{task.locationLabel}</div>
            </div>
          </div>
          {task.speedMult > 1.05 && (
            <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 font-extrabold text-[10px]">
              {task.speedMult.toFixed(1)}x CEPAT
            </span>
          )}
        </div>

        <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden border border-white/10">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-100"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-300">
            {task.mode === 'repair_house' ? 'Memperbaiki atap & dinding...' : 'Membersihkan halaman & ruangan...'}
          </span>
          <span className="font-mono-num font-bold text-emerald-400">
            {pct}% (+{task.reward}$T)
          </span>
        </div>
      </div>
    </div>
  );
};

interface JobsAndQuestsModalProps {
  hud: GameHUDState;
  activeNavTargetId?: string | null;
  onClose: () => void;
  onStartNavigation: (target: JobNavTargetPayload) => void;
  onStopNavigation: () => void;
  onToggleCourier: () => void;
  onToggleService: () => void;
  onToggleMissions: () => void;
  onRequestJob: (cat: JobCategory, scope?: JobScope) => void;
  onCancelActiveJob: () => void;
  onStartRushMission: (scope: JobScope) => void;
  onRestartTimedMission: (missionId: string) => void;
  onClaimStaminaBonus: () => void;
  onUseEnergyPack: (kind: 'meal' | 'shield' | 'turbo') => void;
  onBuyBoostPack: (kind: 'st_shield' | 'st_turbo') => void;
}

export const JobsAndQuestsModal: React.FC<JobsAndQuestsModalProps> = ({
  hud,
  activeNavTargetId,
  onClose,
  onStartNavigation,
  onStopNavigation,
  onToggleCourier,
  onToggleService,
  onToggleMissions,
  onRequestJob,
  onCancelActiveJob,
  onStartRushMission,
  onRestartTimedMission,
  onClaimStaminaBonus,
  onUseEnergyPack,
  onBuyBoostPack,
}) => {
  const [tab, setTab] = useState<'jobs' | 'missions' | 'stamina'>('jobs');
  const [selectedScope, setSelectedScope] = useState<JobScope>('in_city');

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
      <div className="bg-[#0f172a] border border-white/15 rounded-2xl max-w-3xl w-full p-5 max-h-[90vh] flex flex-col gap-4 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center">
              <Briefcase className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold font-display text-white">
                Pusat Tugas, Job Kurir, Jasa & Stamina
              </h2>
              <p className="text-xs text-slate-400">
                Dalam Kota & Antar Kota · Penghasilan Bervariasi · Streak {hud.jobStreak} Job
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-2 bg-[#090d16] p-1 rounded-xl border border-white/10 text-xs shrink-0">
          <button
            onClick={() => setTab('jobs')}
            className={`py-2 px-2 rounded-lg font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              tab === 'jobs' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Truck className="w-3.5 h-3.5 shrink-0" />
            <span>Kurir & Jasa</span>
          </button>
          <button
            onClick={() => setTab('missions')}
            className={`py-2 px-2 rounded-lg font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              tab === 'missions' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Timer className="w-3.5 h-3.5 shrink-0" />
            <span>Misi & Timer</span>
          </button>
          <button
            onClick={() => setTab('stamina')}
            className={`py-2 px-2 rounded-lg font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              tab === 'stamina' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Zap className="w-3.5 h-3.5 shrink-0" />
            <span>Bonus Stamina</span>
            {!hud.staminaBonusClaimed && (
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
            )}
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto pr-1 space-y-4 text-xs">
          {tab === 'jobs' && (
            <>
              {/* Active Job Tracker */}
              {hud.activeCourierJob && (
                <div className="bg-emerald-950/35 border border-emerald-400/50 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-extrabold text-[10px]">
                        TUGAS AKTIF
                      </span>
                      <span className="font-bold text-white text-sm">{hud.activeCourierJob.title}</span>
                    </div>
                    <span className="font-mono-num font-bold text-emerald-400 text-sm">
                      +{hud.activeCourierJob.reward}$T
                    </span>
                  </div>
                  <p className="text-slate-200">{hud.activeCourierJob.hintId}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                    <span className="text-emerald-300 font-semibold">
                      Status:{' '}
                      {hud.activeCourierJob.jobKind === 'clean_house' ||
                      hud.activeCourierJob.jobKind === 'repair_house'
                        ? `Menuju ${hud.activeCourierJob.pickupLabel} → Tekan (E)`
                        : hud.activeCourierJob.pickedUp
                          ? `Siap diantar! Menuju ${hud.activeCourierJob.dropoffLabel}`
                          : `Belum diambil (${hud.activeCourierJob.pickupLabel})`}
                    </span>
                    <div className="flex items-center gap-2">
                      {(() => {
                        const job = hud.activeCourierJob!;
                        const navId = `job_active:${job.id}`;
                        const isGuided = activeNavTargetId === navId;
                        const isService = job.jobKind === 'clean_house' || job.jobKind === 'repair_house';
                        const targetPos = isService || !job.pickedUp ? job.pickupPos : job.dropoffPos;
                        const targetName = isService || !job.pickedUp ? job.pickupLabel : job.dropoffLabel;
                        return (
                          <button
                            onClick={() => {
                              if (isGuided) {
                                onStopNavigation();
                              } else {
                                onStartNavigation({
                                  id: navId,
                                  name: targetName,
                                  subtitle: job.title,
                                  x: targetPos.x,
                                  z: targetPos.z,
                                  color: '#10b981',
                                });
                              }
                            }}
                            className={`px-3 py-1 rounded-lg font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors ${
                              isGuided
                                ? 'bg-amber-400/20 border border-amber-400/50 text-amber-200 hover:bg-amber-400/30'
                                : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
                            }`}
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>{isGuided ? 'Hentikan Pandu' : 'Pandu Navigasi'}</span>
                          </button>
                        );
                      })()}
                      <button
                        onClick={onCancelActiveJob}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 hover:bg-rose-500/30 font-semibold cursor-pointer"
                      >
                        Batalkan Tugas
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Area Scope Selector */}
              <div className="bg-[#090d16] border border-white/10 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-white">Jangkauan Rute Pekerjaan</div>
                  <div className="text-[11px] text-slate-400">
                    Antar Kota menjangkau Kota Utara/Timur/Selatan/Barat dengan bayaran lebih besar
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setSelectedScope('in_city')}
                    className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                      selectedScope === 'in_city'
                        ? 'bg-cyan-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    Dalam Kota
                  </button>
                  <button
                    onClick={() => setSelectedScope('inter_city')}
                    className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                      selectedScope === 'inter_city'
                        ? 'bg-violet-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    Antar Kota (Bayaran Tinggi)
                  </button>
                </div>
              </div>

              {/* Section 1: Courier & Driver */}
              <div className="bg-[#090d16] border border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-white text-sm flex items-center gap-2">
                      <Package className="w-4 h-4 text-emerald-400" />
                      <span>Job Kurir, Driver & Pesanan Toko</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Aktifkan agar notifikasi order otomatis muncul. Beli Donat boleh dari kedai mana saja! Ikan Segar bisa mancing dulu atau beli di Pasar Ikan.
                    </p>
                  </div>
                  <button
                    onClick={onToggleCourier}
                    className={`px-3.5 py-1.5 rounded-lg font-bold cursor-pointer shrink-0 ${
                      hud.courierJobActive
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {hud.courierJobActive ? 'Aktif ✓' : 'Aktifkan'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    onClick={() => {
                      onRequestJob('parcel', selectedScope);
                      onClose();
                    }}
                    className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-left flex items-start gap-2.5 cursor-pointer transition-colors"
                  >
                    <Package className="w-4 h-4 text-sky-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-bold text-white">Antar Barang / Paket</div>
                      <div className="text-[11px] text-slate-400">Ambil paket lalu antar ke tujuan · 110$T–650$T</div>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      onRequestJob('passenger', selectedScope);
                      onClose();
                    }}
                    className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-left flex items-start gap-2.5 cursor-pointer transition-colors"
                  >
                    <UserCheck className="w-4 h-4 text-indigo-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-bold text-white">Antar Orang (Driver)</div>
                      <div className="text-[11px] text-slate-400">Jemput penumpang ke lokasi tujuan · 130$T–680$T</div>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      onRequestJob('food_shop', selectedScope);
                      onClose();
                    }}
                    className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-pink-400/25 text-left flex items-start gap-2.5 cursor-pointer transition-colors"
                  >
                    <Coffee className="w-4 h-4 text-pink-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-bold text-white">Antar Makanan (Donat / Kedai)</div>
                      <div className="text-[11px] text-slate-400">Beli donat di kedai mana aja lalu antar · 110$T–620$T</div>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      onRequestJob('fresh_fish', selectedScope);
                      onClose();
                    }}
                    className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/25 text-left flex items-start gap-2.5 cursor-pointer transition-colors"
                  >
                    <Fish className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-bold text-white">Pesanan Ikan Segar</div>
                      <div className="text-[11px] text-slate-400">Mancing sendiri atau beli di Pasar Ikan · 140$T–720$T</div>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      onRequestJob('farm_supply', selectedScope);
                      onClose();
                    }}
                    className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-lime-400/25 text-left flex items-start gap-2.5 cursor-pointer transition-colors"
                  >
                    <Sprout className="w-4 h-4 text-lime-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-bold text-white">Antar Pupuk & Bibit Tani</div>
                      <div className="text-[11px] text-slate-400">Beli di Toko Pupuk & Bibit lalu antar ke perkebunan · 150$T–760$T</div>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      onRequestJob('farm_harvest', selectedScope);
                      onClose();
                    }}
                    className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-yellow-400/25 text-left flex items-start gap-2.5 cursor-pointer transition-colors"
                  >
                    <Warehouse className="w-4 h-4 text-yellow-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-bold text-white">Angkut Hasil Perkebunan</div>
                      <div className="text-[11px] text-slate-400">Ambil panen kebun ke Gudang Tani atau Rumah Warga · 170$T–820$T</div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Section 2: Jasa Layanan Rumah */}
              <div className="bg-[#090d16] border border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-white text-sm flex items-center gap-2">
                      <Home className="w-4 h-4 text-amber-400" />
                      <span>Bagian Jasa (Bersihkan & Perbaiki Rumah)</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Datang ke rumah warga yang memesan, tekan (E) untuk bekerja. Turbo membuat pekerjaan 2x lebih cepat!
                    </p>
                  </div>
                  <button
                    onClick={onToggleService}
                    className={`px-3.5 py-1.5 rounded-lg font-bold cursor-pointer shrink-0 ${
                      hud.serviceJobActive
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {hud.serviceJobActive ? 'Aktif ✓' : 'Aktifkan'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    onClick={() => {
                      onRequestJob('clean_house', selectedScope);
                      onClose();
                    }}
                    className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-emerald-400/25 text-left flex items-start gap-2.5 cursor-pointer transition-colors"
                  >
                    <Sparkles className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-bold text-white">Order Bersihkan Rumah</div>
                      <div className="text-[11px] text-slate-400">Datang ke rumah warga & bersihkan · 150$T–320$T</div>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      onRequestJob('repair_house', selectedScope);
                      onClose();
                    }}
                    className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-amber-400/25 text-left flex items-start gap-2.5 cursor-pointer transition-colors"
                  >
                    <Hammer className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-bold text-white">Order Perbaiki Rumah</div>
                      <div className="text-[11px] text-slate-400">Perbaiki kerusakan rumah klien · 190$T–420$T</div>
                    </div>
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'missions' && (
            <>
              {/* Repeatable Timed Rush Launcher */}
              <div className="bg-[#090d16] border border-amber-400/35 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-white text-sm flex items-center gap-2">
                      <Clock className="w-4 h-4 text-amber-400" />
                      <span>Misi Aplikasi Berwaktu (Ke Tempat A Dalam Sekian Detik)</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Uji kecepatanmu! Capai lokasi tujuan sebelum hitungan mundur habis untuk bonus uang & XP.
                    </p>
                  </div>
                </div>

                {hud.timedRushMission && (
                  <div
                    className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2 ${
                      hud.timedRushMission.status === 'active'
                        ? 'bg-amber-500/10 border-amber-400/50 text-amber-100'
                        : hud.timedRushMission.status === 'completed'
                          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                          : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                    }`}
                  >
                    <div>
                      <div className="font-bold">
                        {hud.timedRushMission.title} → {hud.timedRushMission.destinationName}
                      </div>
                      <div className="text-[11px]">
                        {hud.timedRushMission.status === 'active'
                          ? `Sisa Waktu: ${Math.ceil(hud.timedRushMission.timeLeftSec)} detik · Hadiah +${hud.timedRushMission.reward}$T`
                          : hud.timedRushMission.status === 'completed'
                            ? `Berhasil diselesaikan! (+${hud.timedRushMission.reward}$T)`
                            : 'Waktu habis! Coba mulai tantangan lagi.'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {hud.timedRushMission.status === 'active' && (() => {
                        const rush = hud.timedRushMission!;
                        const navId = `rush_active:${rush.id}`;
                        const isGuided = activeNavTargetId === navId;
                        return (
                          <button
                            onClick={() => {
                              if (isGuided) {
                                onStopNavigation();
                              } else {
                                onStartNavigation({
                                  id: navId,
                                  name: rush.destinationName,
                                  subtitle: rush.title,
                                  x: rush.targetPos.x,
                                  z: rush.targetPos.z,
                                  color: '#f59e0b',
                                });
                              }
                            }}
                            className={`px-2.5 py-1.5 rounded-lg font-extrabold text-[11px] flex items-center gap-1 cursor-pointer transition-colors ${
                              isGuided
                                ? 'bg-amber-400/25 border border-amber-400/60 text-amber-200'
                                : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
                            }`}
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>{isGuided ? 'Hentikan Pandu' : 'Pandu Navigasi'}</span>
                          </button>
                        );
                      })()}
                      <span className="font-mono-num font-extrabold text-base">
                        {Math.ceil(hud.timedRushMission.timeLeftSec)}s
                      </span>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    onClick={() => {
                      onStartRushMission('in_city');
                      onClose();
                    }}
                    className="py-2.5 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Navigation className="w-4 h-4" />
                    <span>Mulai Misi Kilat Dalam Kota</span>
                  </button>
                  <button
                    onClick={() => {
                      onStartRushMission('inter_city');
                      onClose();
                    }}
                    className="py-2.5 px-3 rounded-xl bg-violet-500 hover:bg-violet-400 text-white font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Rocket className="w-4 h-4" />
                    <span>Mulai Misi Kilat Antar Kota</span>
                  </button>
                </div>
              </div>

              {/* Story & Application Mission List */}
              <div className="bg-[#090d16] border border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-white text-sm">Daftar Misi Aplikasi</div>
                    <div className="text-[11px] text-slate-400">
                      Selesaikan misi bertahap maupun misi tantangan berwaktu
                    </div>
                  </div>
                  <button
                    onClick={onToggleMissions}
                    className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                      hud.missionsActive ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {hud.missionsActive ? 'Mode Misi ON' : 'Mode Misi OFF'}
                  </button>
                </div>

                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {hud.missions.map((m) => (
                    <div
                      key={m.id}
                      className={`p-3 rounded-xl border ${
                        m.completed
                          ? 'bg-emerald-950/30 border-emerald-500/30 text-slate-300'
                          : 'bg-slate-900/90 border-white/10 text-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold flex items-center gap-2 flex-wrap">
                          <span>{m.title}</span>
                          {m.timeLimitSec && !m.completed && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/40 text-amber-300 font-mono-num text-[10px]">
                              ⏱ {Math.ceil(m.timeLeftSec ?? m.timeLimitSec)}s
                            </span>
                          )}
                        </div>
                        <span className="font-mono-num font-bold text-emerald-400 shrink-0">
                          {m.completed ? 'SELESAI ✓' : `+${m.reward}$T`}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">{m.description}</p>
                      {!m.completed && (m.timeLimitSec || m.targetPos) && (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[10px] text-slate-400">
                            Progress: {Math.min(m.goal, Math.round(m.progress))}/{m.goal}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {m.targetPos && (() => {
                              const navId = `mission:${m.id}`;
                              const isGuided = activeNavTargetId === navId;
                              return (
                                <button
                                  onClick={() => {
                                    if (isGuided) {
                                      onStopNavigation();
                                    } else {
                                      onStartNavigation({
                                        id: navId,
                                        name: m.title,
                                        subtitle: m.description,
                                        x: m.targetPos!.x,
                                        z: m.targetPos!.z,
                                        color: '#fbbf24',
                                      });
                                    }
                                  }}
                                  className={`px-2.5 py-1 rounded-lg font-extrabold text-[10px] flex items-center gap-1 cursor-pointer transition-colors ${
                                    isGuided
                                      ? 'bg-amber-400/25 border border-amber-400/60 text-amber-200'
                                      : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
                                  }`}
                                >
                                  <Navigation className="w-3 h-3" />
                                  <span>{isGuided ? 'Hentikan Pandu' : 'Pandu Navigasi'}</span>
                                </button>
                              );
                            })()}
                            {m.timeLimitSec && (
                              <button
                                onClick={() => {
                                  onRestartTimedMission(m.id);
                                  onClose();
                                }}
                                className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[10px] cursor-pointer"
                              >
                                Mulai / Ulangi Timer ({m.timeLimitSec}s)
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'stamina' && (
            <>
              {/* Starter Bonus Modal Stamina */}
              <div className="bg-gradient-to-br from-emerald-950/60 to-cyan-950/50 border border-emerald-400/45 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 font-bold text-white text-sm">
                    <Gift className="w-5 h-5 text-amber-400" />
                    <span>Bonus Modal Mengisi & Menjaga Stamina</span>
                  </div>
                  <p className="text-[11px] text-slate-200 leading-relaxed">
                    Klaim modal awal gratis: <strong>+150$T Tunai (TAR)</strong>, <strong>2x Eliksir Turbo</strong> (lari & kendaraan jauh lebih cepat), <strong>1x Penjaga Stamina</strong>, dan <strong>2x Paket Makan Instan</strong>!
                  </p>
                </div>
                <button
                  onClick={onClaimStaminaBonus}
                  disabled={hud.staminaBonusClaimed}
                  className={`px-4 py-2.5 rounded-xl font-extrabold text-xs shrink-0 transition-colors ${
                    hud.staminaBonusClaimed
                      ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 cursor-default'
                      : 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                  }`}
                >
                  {hud.staminaBonusClaimed ? 'Bonus Sudah Diklaim ✓' : 'Klaim Bonus Modal Gratis!'}
                </button>
              </div>

              {/* Active Boosters Status */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="bg-[#090d16] border border-white/10 rounded-xl p-3">
                  <div className="text-[11px] text-slate-400">Kondisi Stamina</div>
                  <div className="text-base font-bold font-mono-num text-emerald-400 mt-0.5">
                    {hud.stamina}% {hud.stamina >= 80 ? '· PRIMA (+12% Speed)' : ''}
                  </div>
                </div>
                <div className="bg-[#090d16] border border-white/10 rounded-xl p-3">
                  <div className="text-[11px] text-slate-400">Mode Turbo Super</div>
                  <div className="text-base font-bold font-mono-num text-amber-300 mt-0.5">
                    {hud.turboBoostTimer > 0 ? `AKTIF (${hud.turboBoostTimer}s)` : 'Tidak Aktif'}
                  </div>
                </div>
                <div className="bg-[#090d16] border border-white/10 rounded-xl p-3">
                  <div className="text-[11px] text-slate-400">Penjaga Stamina (-75% Boros)</div>
                  <div className="text-base font-bold font-mono-num text-cyan-300 mt-0.5">
                    {hud.staminaShieldTimer > 0 ? `AKTIF (${hud.staminaShieldTimer}s)` : 'Tidak Aktif'}
                  </div>
                </div>
              </div>

              {/* Backpack Items */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-[#090d16] border border-white/10 rounded-xl p-3.5 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white flex items-center gap-1.5">
                        <Utensils className="w-4 h-4 text-emerald-400" />
                        Paket Makan
                      </span>
                      <span className="font-mono-num font-bold text-emerald-300">
                        x{hud.energyPacks.mealCount}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Langsung isi stamina ke 100%. Selesaikan tiap 3 job untuk mendapat +1 gratis!
                    </p>
                  </div>
                  <button
                    onClick={() => onUseEnergyPack('meal')}
                    disabled={hud.energyPacks.mealCount <= 0}
                    className={`w-full py-2 rounded-lg font-bold ${
                      hud.energyPacks.mealCount > 0
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    Isi Stamina 100%
                  </button>
                </div>

                <div className="bg-[#090d16] border border-cyan-400/25 rounded-xl p-3.5 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white flex items-center gap-1.5">
                        <Shield className="w-4 h-4 text-cyan-400" />
                        Penjaga Stamina
                      </span>
                      <span className="font-mono-num font-bold text-cyan-300">
                        x{hud.energyPacks.shieldCount}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Menjaga stamina 75% lebih awet selama 3 menit penuh saat kerja atau berkendara.
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => onUseEnergyPack('shield')}
                      disabled={hud.energyPacks.shieldCount <= 0}
                      className={`flex-1 py-2 rounded-lg font-bold ${
                        hud.energyPacks.shieldCount > 0
                          ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      Pakai
                    </button>
                    <button
                      onClick={() => onBuyBoostPack('st_shield')}
                      className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold cursor-pointer"
                    >
                      Beli 35$T
                    </button>
                  </div>
                </div>

                <div className="bg-[#090d16] border border-amber-400/25 rounded-xl p-3.5 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white flex items-center gap-1.5">
                        <Rocket className="w-4 h-4 text-amber-400" />
                        Eliksir Turbo
                      </span>
                      <span className="font-mono-num font-bold text-amber-300">
                        x{hud.energyPacks.turboCount}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Jalan +45%, kecepatan & akselerasi kendaraan +25%, dan kerja jasa 2x lebih cepat!
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => onUseEnergyPack('turbo')}
                      disabled={hud.energyPacks.turboCount <= 0}
                      className={`flex-1 py-2 rounded-lg font-bold ${
                        hud.energyPacks.turboCount > 0
                          ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      Aktifkan
                    </button>
                    <button
                      onClick={() => onBuyBoostPack('st_turbo')}
                      className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold cursor-pointer"
                    >
                      Beli 45$T
                    </button>
                  </div>
                </div>
              </div>

              {/* Job Streak Meter */}
              <div className="bg-[#090d16] border border-white/10 rounded-xl p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Flame className="w-5 h-5 text-orange-400 shrink-0" />
                  <div>
                    <div className="font-bold text-white">Streak Kerja Aktif: {hud.jobStreak} Tugas Selesai</div>
                    <div className="text-[11px] text-slate-400">
                      Setiap kelipatan 3 pekerjaan kurir/jasa otomatis berhadiah +1 Paket Makan Stamina gratis!
                    </div>
                  </div>
                </div>
                <span className="font-mono-num font-bold text-orange-300 text-sm shrink-0">
                  {hud.jobStreak % 3}/3
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

interface PropertyPortfolioModalProps {
  hud: GameHUDState;
  onClose: () => void;
  onBuyProperty: (kind: PropertyKind) => void;
  onCollectRent: () => void;
}

export const PropertyPortfolioModal: React.FC<PropertyPortfolioModalProps> = ({
  hud,
  onClose,
  onBuyProperty,
  onCollectRent,
}) => {
  const ownedCounts = hud.ownedProperties.reduce<Record<string, { count: number; lastRoll?: number }>>(
    (acc, p) => {
      const prev = acc[p.kind] || { count: 0 };
      acc[p.kind] = {
        count: prev.count + 1,
        lastRoll: p.lastRentRoll ?? prev.lastRoll,
      };
      return acc;
    },
    {}
  );

  const minTotalPotential = hud.ownedProperties.reduce((sum, p) => {
    const def = PROPERTY_CATALOG.find((d) => d.kind === p.kind);
    return sum + (def ? def.rentMin : 0);
  }, 0);
  const maxTotalPotential = hud.ownedProperties.reduce((sum, p) => {
    const def = PROPERTY_CATALOG.find((d) => d.kind === p.kind);
    return sum + (def ? def.rentMax : 0);
  }, 0);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
      <div className="bg-[#0f172a] border border-cyan-400/35 rounded-2xl max-w-3xl w-full p-5 max-h-[90vh] flex flex-col gap-4 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center">
              <Building2 className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold font-display text-white">
                Properti Hunian & Apartemen Sewaan
              </h2>
              <p className="text-xs text-slate-400">
                Beli rumah kecil hingga apartemen 8 lantai — harga sewa bervariasi sesuai kondisi pasar!
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary & Rent Harvest Bar */}
        <div className="bg-[#090d16] border border-white/10 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <div className="space-y-0.5">
            <div className="text-slate-300">
              Saldo Tunai: <strong className="font-mono-num text-emerald-400 text-sm">{hud.money}$T</strong> · Dimiliki:{' '}
              <strong className="text-cyan-300">{hud.ownedProperties.length} Properti</strong>
            </div>
            <div className="text-[11px] text-slate-400">
              {hud.ownedProperties.length > 0
                ? `Estimasi Pendapatan Sewa Variatif: ${minTotalPotential}$T – ${maxTotalPotential}$T per panen`
                : 'Belum ada properti yang dimiliki.'}
            </div>
            {hud.lastRentSummary && (
              <div className="text-[11px] text-emerald-300 font-semibold">
                Panen terakhir: +{hud.lastRentSummary.total}$T ({hud.lastRentSummary.count} properti · Pasar:{' '}
                {hud.lastRentSummary.marketLabel})
              </div>
            )}
          </div>

          <button
            onClick={onCollectRent}
            disabled={hud.ownedProperties.length === 0 || hud.propertyRentCooldownSec > 0}
            className={`px-4 py-2.5 rounded-xl font-extrabold flex items-center gap-2 transition-colors ${
              hud.ownedProperties.length > 0 && hud.propertyRentCooldownSec === 0
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                : 'bg-slate-800 text-slate-400 cursor-not-allowed'
            }`}
          >
            <Coins className="w-4 h-4" />
            <span>
              {hud.ownedProperties.length === 0
                ? 'Beli Properti Dulu'
                : hud.propertyRentCooldownSec > 0
                  ? `Tunggu ${hud.propertyRentCooldownSec}s`
                  : 'Ambil Uang Sewa Sekarang'}
            </span>
          </button>
        </div>

        {/* 7 Property Tiers Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 overflow-y-auto pr-1">
          {PROPERTY_CATALOG.map((prop) => {
            const info = ownedCounts[prop.kind];
            const canAfford = hud.money >= prop.price;
            return (
              <div
                key={prop.kind}
                className="bg-[#090d16] border border-white/10 rounded-xl p-3.5 flex flex-col justify-between gap-3 text-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">{prop.emoji}</span>
                      <div>
                        <div className="font-bold text-sm text-white">{prop.nameId}</div>
                        <div className="text-[11px] text-cyan-300 font-semibold">
                          {prop.floors} Lantai · Sewa {prop.rentMin}$T–{prop.rentMax}$T/panen
                        </div>
                      </div>
                    </div>
                    {info && info.count > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-bold text-[10px] shrink-0">
                        Milik: {info.count}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-2 leading-snug">{prop.descId}</p>
                  {info?.lastRoll !== undefined && (
                    <div className="mt-1.5 text-[10px] text-emerald-300 font-mono-num">
                      Sewa terakhir diterima: +{info.lastRoll}$T
                    </div>
                  )}
                </div>

                <button
                  onClick={() => onBuyProperty(prop.kind)}
                  disabled={!canAfford}
                  className={`w-full py-2 rounded-lg font-bold transition-colors flex items-center justify-center gap-1.5 ${
                    canAfford
                      ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {canAfford ? `Beli Properti (${prop.price}$T)` : `Butuh ${prop.price}$T`}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
