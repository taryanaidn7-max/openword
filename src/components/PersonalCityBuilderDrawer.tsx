import React, { useEffect, useState } from 'react';
import { ArrowUpCircle, Building2, Coins, Compass, Hammer, MapPin, ShieldCheck, Trash2, X } from 'lucide-react';
import { PERSONAL_CITY_BLOCKS } from '../game/PersonalCityBuilder';
import { CITY_BUILD_CATALOG, type CityBuildObject, type PersonalCityMeta } from '../game/types';

interface PersonalCityBuilderDrawerProps {
  city: PersonalCityMeta;
  objects: CityBuildObject[];
  money: number;
  vaultProtected: boolean;
  isOwner: boolean;
  isEn: boolean;
  selectedLotId: string | null;
  onSelectLot: (lotId: string | null) => void;
  onSelectNearestLot: () => string | null;
  onBuilderOpenChange?: (open: boolean) => void;
  onPlace: (kind: string) => Promise<boolean>;
  onUpgrade: (objectId: string) => Promise<boolean>;
  onDelete: (objectId: string) => Promise<boolean>;
  onCollectRent: () => Promise<boolean>;
}

export const PersonalCityBuilderDrawer: React.FC<PersonalCityBuilderDrawerProps> = ({
  city,
  objects,
  money,
  vaultProtected,
  isOwner,
  isEn,
  selectedLotId,
  onSelectLot,
  onSelectNearestLot,
  onBuilderOpenChange,
  onPlace,
  onUpgrade,
  onDelete,
  onCollectRent,
}) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'build' | 'manage'>('build');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    onBuilderOpenChange?.(open);
    return () => {
      onBuilderOpenChange?.(false);
    };
  }, [open, onBuilderOpenChange]);

  if (!isOwner) return null;

  const estimatedRent = objects.reduce((acc, obj) => {
    const def = CITY_BUILD_CATALOG.find((c) => c.kind === obj.kind);
    return acc + (def ? def.rentPerCycle * Math.max(1, obj.level) : 0);
  }, 0);

  const isLotOccupied = (lotId: string) => {
    const lot = PERSONAL_CITY_BLOCKS.find((l) => l.id === lotId);
    if (!lot) return false;
    return objects.some(
      (o) =>
        o.category !== 'infrastructure' &&
        Math.abs(o.x - lot.x) <= lot.halfW - 0.5 &&
        Math.abs(o.z - lot.z) <= lot.halfD - 0.5
    );
  };

  const selectedLot = selectedLotId
    ? PERSONAL_CITY_BLOCKS.find((l) => l.id === selectedLotId) || null
    : null;
  const selectedLotOccupied = selectedLot ? isLotOccupied(selectedLot.id) : false;

  const handleAction = async (key: string, fn: () => Promise<boolean>) => {
    if (busyId) return;
    setBusyId(key);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed right-3 top-20 z-20 flex flex-col items-end gap-2 pointer-events-auto">
      {!open ? (
        <div className="flex items-center gap-1.5">
          {estimatedRent > 0 && (
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void handleAction('rent', onCollectRent)}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 disabled:opacity-60 text-white text-xs font-bold px-3 py-2 shadow-lg border border-emerald-300/30 transition"
            >
              <Coins className="w-3.5 h-3.5" />
              <span>{isEn ? `Rent +${estimatedRent}$T` : `Sewa +${estimatedRent}$T`}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 text-xs font-extrabold px-3.5 py-2 shadow-lg border border-amber-200/50 transition"
          >
            <Hammer className="w-4 h-4" />
            <span>{isEn ? 'Build City' : 'Bangun Kota'}</span>
            <span className="rounded bg-slate-950/20 px-1.5 py-0.5 text-[10px]">
              {objects.length}
            </span>
          </button>
        </div>
      ) : (
        <div className="w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-[#0b1220]/95 border border-white/15 shadow-2xl backdrop-blur-md text-slate-100 overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-900/90 border-b border-white/10">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="truncate">
                <div className="text-xs font-bold truncate">{city.name}</div>
                <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                  <span>Lv.{city.cityLevel}</span>
                  <span>·</span>
                  <span>{objects.length} {isEn ? 'built' : 'objek'}</span>
                  {vaultProtected && (
                    <span className="inline-flex items-center gap-0.5 text-emerald-400 font-semibold">
                      <ShieldCheck className="w-3 h-3" /> AES-256
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
              aria-label="Close builder"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-3 pt-2.5 pb-2 flex items-center gap-1.5 border-b border-white/10">
            <button
              type="button"
              onClick={() => setTab('build')}
              className={`flex-1 text-xs font-bold py-1.5 rounded-lg transition ${
                tab === 'build'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {isEn ? 'Catalog' : 'Katalog Bangunan'}
            </button>
            <button
              type="button"
              onClick={() => setTab('manage')}
              className={`flex-1 text-xs font-bold py-1.5 rounded-lg transition ${
                tab === 'manage'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {isEn ? `Built (${objects.length})` : `Terbangun (${objects.length})`}
            </button>
          </div>

          {tab === 'build' ? (
            <div className="p-2.5 space-y-2 max-h-80 overflow-y-auto">
              {/* Step 1: Select Parcel Block Area First */}
              <div className="rounded-xl bg-slate-900/95 border border-amber-400/25 p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="text-[11px] font-bold text-amber-200 truncate">
                      {isEn ? '1. Select Lot Area' : '1. Pilih Area Blok (20×20m)'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectNearestLot()}
                    className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold text-amber-200 shrink-0"
                  >
                    <Compass className="w-3 h-3" />
                    <span>{isEn ? 'Nearest Free' : 'Blok Terdekat'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-6 gap-1">
                  {PERSONAL_CITY_BLOCKS.map((lot) => {
                    const occupied = isLotOccupied(lot.id);
                    const isSelected = selectedLotId === lot.id;
                    const shortLabel = lot.label.replace(/^Blok\s+/i, '');
                    return (
                      <button
                        key={lot.id}
                        type="button"
                        onClick={() => onSelectLot(lot.id)}
                        title={`${lot.label} · ${lot.district}`}
                        className={`rounded-md py-1 text-[10px] font-bold transition border ${
                          isSelected
                            ? 'bg-amber-400 text-slate-950 border-white shadow-sm'
                            : occupied
                              ? 'bg-rose-950/60 text-rose-300/80 border-rose-500/30'
                              : 'bg-emerald-950/50 hover:bg-emerald-800/60 text-emerald-200 border-emerald-500/30'
                        }`}
                      >
                        {shortLabel}
                      </button>
                    );
                  })}
                </div>

                <div className="text-[10px] leading-snug text-slate-300 flex items-center justify-between gap-1 pt-0.5">
                  <span className="truncate">
                    {selectedLot
                      ? selectedLotOccupied
                        ? `${selectedLot.label} · ${isEn ? 'Occupied — pick a green lot' : 'Terisi — pilih blok hijau'}`
                        : `${selectedLot.label} (${selectedLot.district})`
                      : isEn
                        ? 'Tap ground in 3D or pick a green lot'
                        : 'Ketuk tanah 3D atau pilih blok hijau'}
                  </span>
                  <span className="text-cyan-300 font-semibold shrink-0">
                    {isEn ? 'Door → Road' : 'Pintu → Jalan'}
                  </span>
                </div>
              </div>

              {/* Step 2: Building Catalog */}
              <div className="text-[10px] text-slate-400 px-1">
                {isEn
                  ? '2. Pick building (Kota Utama styles · 1F/2F/3F houses & skyscrapers):'
                  : '2. Pilih bangunan (Model Kota Utama · Rumah 1–3 Lt & Apartemen):'}
              </div>
              {CITY_BUILD_CATALOG.map((item) => {
                const canAfford = money >= item.price;
                const needsFreeLot = item.category !== 'infrastructure';
                const lotReady = !needsFreeLot || (Boolean(selectedLot) && !selectedLotOccupied);
                const enabled = canAfford && lotReady && busyId === null;
                return (
                  <div
                    key={item.kind}
                    className="flex items-center justify-between gap-2 rounded-xl bg-slate-900/80 border border-white/10 px-2.5 py-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-lg leading-none">{item.emoji}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">
                          {isEn ? item.nameEn : item.nameId}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {item.rentPerCycle > 0
                            ? `+${item.rentPerCycle}$T/${isEn ? 'cycle' : 'sewa'}`
                            : isEn
                              ? 'City Infrastructure (Free Place)'
                              : 'Infrastruktur Jalan (Bebas Taruh)'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!enabled}
                      onClick={() => void handleAction(item.kind, () => onPlace(item.kind))}
                      className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                        enabled
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                      title={
                        !lotReady
                          ? isEn
                            ? 'Select an empty green block area first'
                            : 'Pilih blok lahan kosong (hijau) terlebih dahulu'
                          : undefined
                      }
                    >
                      {busyId === item.kind ? '...' : `${item.price}$T`}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-2.5 space-y-1.5 max-h-72 overflow-y-auto">
              {objects.length === 0 ? (
                <div className="text-center py-6 text-xs text-slate-400">
                  {isEn
                    ? 'No buildings yet. Switch to Catalog to start building your city!'
                    : 'Belum ada bangunan. Pilih Katalog Bangunan untuk mulai membangun kotamu!'}
                </div>
              ) : (
                objects.map((obj) => {
                  const def = CITY_BUILD_CATALOG.find((c) => c.kind === obj.kind);
                  const maxLvl = def?.maxLevel ?? 5;
                  const upgradeCost = def ? Math.round(def.price * obj.level * 0.85) : 150;
                  const canUpgrade = obj.level < maxLvl && money >= upgradeCost;
                  return (
                    <div
                      key={obj.objectId}
                      className="flex items-center justify-between gap-2 rounded-xl bg-slate-900/80 border border-white/10 px-2.5 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-base leading-none">{def?.emoji || '🏗️'}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">
                            {isEn ? def?.nameEn || obj.kind : def?.nameId || obj.kind}{' '}
                            <span className="text-cyan-400 font-bold">Lv.{obj.level}</span>
                          </div>
                          <div className="text-[10px] text-slate-400">
                            X:{Math.round(obj.x)} Z:{Math.round(obj.z)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {obj.level < maxLvl && (
                          <button
                            type="button"
                            disabled={!canUpgrade || busyId !== null}
                            onClick={() =>
                              void handleAction(`up_${obj.objectId}`, () => onUpgrade(obj.objectId))
                            }
                            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                              canUpgrade
                                ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                            title={isEn ? 'Upgrade building' : 'Upgrade bangunan'}
                          >
                            <ArrowUpCircle className="w-3 h-3" />
                            <span>{upgradeCost}$T</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() =>
                            void handleAction(`del_${obj.objectId}`, () => onDelete(obj.objectId))
                          }
                          className="p-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/40 text-rose-300 transition"
                          title={isEn ? 'Demolish (50% refund)' : 'Bongkar (refund 50%)'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {estimatedRent > 0 && (
            <div className="px-3 py-2 bg-slate-900/90 border-t border-white/10">
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleAction('rent', onCollectRent)}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold py-2 transition"
              >
                <Coins className="w-3.5 h-3.5" />
                <span>
                  {isEn
                    ? `Collect City Rent (+${estimatedRent}$T)`
                    : `Ambil Pendapatan Sewa Kota (+${estimatedRent}$T)`}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
