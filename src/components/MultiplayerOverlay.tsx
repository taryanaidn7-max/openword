import React, { useState } from 'react';
import {
  Check,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Send,
  Users,
  X,
} from 'lucide-react';
import type {
  CityVisitRequest,
  GameHUDState,
  RemotePlayerState,
} from '../game/types';

interface VisitNotificationBannerProps {
  requests: CityVisitRequest[];
  busyRequestId: string | null;
  isEn: boolean;
  onRespond: (requestId: string, decision: 'approved' | 'rejected') => void;
}

export const VisitNotificationBanner: React.FC<VisitNotificationBannerProps> = ({
  requests,
  busyRequestId,
  isEn,
  onRespond,
}) => {
  if (requests.length === 0) return null;
  const req = requests[0];
  const isBusy = busyRequestId === req.requestId;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed top-14 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,420px)] bg-[#0f172a]/95 backdrop-blur-md border border-cyan-400/60 rounded-2xl p-3.5 shadow-2xl text-white"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0">
            <Users className="w-4 h-4 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300">
              {isEn ? 'Personal City Visit Request' : 'Notifikasi Permintaan Berkunjung'}
              {requests.length > 1 ? ` (+${requests.length - 1})` : ''}
            </div>
            <div className="text-xs sm:text-sm font-bold text-white mt-0.5 leading-snug">
              <span className="text-amber-300">{req.visitorName}</span>{' '}
              {isEn ? 'wants to visit' : 'ingin berkunjung ke'}{' '}
              <span className="text-emerald-300">{req.cityName}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 mt-3">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onRespond(req.requestId, 'approved')}
          className="flex-1 py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
        >
          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          <span>{isEn ? 'Confirm & Allow' : 'Konfirmasi & Izinkan'}</span>
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onRespond(req.requestId, 'rejected')}
          className="px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 disabled:opacity-50 text-rose-200 font-bold text-xs flex items-center justify-center gap-1 transition cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>{isEn ? 'Decline' : 'Tolak'}</span>
        </button>
      </div>
    </div>
  );
};

interface MultiplayerOverlayProps {
  hud: GameHUDState;
  isSignedIn: boolean;
  isVerified: boolean;
  onlinePlayers: RemotePlayerState[];
  syncError?: string | null;
  isEn: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
  onSignIn: () => void;
  onTeleportToPlayer: (player: RemotePlayerState) => void;
  onSendChat: (text: string) => void;
}

const QUICK_EMOTES = [
  '👋 Halo semuanya!',
  '🚗 Ayo jalan bareng!',
  '🏙️ Yuk mampir ke kotaku!',
  '🎣 Mancing bareng yuk!',
];

export const MultiplayerOverlay: React.FC<MultiplayerOverlayProps> = ({
  hud,
  isSignedIn,
  isVerified,
  onlinePlayers,
  syncError,
  isEn,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
  onSignIn,
  onTeleportToPlayer,
  onSendChat,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');

  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === 'function' ? next(open) : next;
    if (controlledOpen === undefined) {
      setInternalOpen(resolved);
    }
    onOpenChange?.(resolved);
  };

  const localCityId = hud.activePersonalCity?.cityId || '';
  const sameWorldPlayers = onlinePlayers.filter(
    (p) =>
      p.worldMode === hud.worldMode &&
      (hud.worldMode === 'adventure_city' || p.cityId === localCityId)
  );

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean) return;
    onSendChat(clean);
    setChatInput('');
  };

  if (hideTrigger && !open) {
    return null;
  }

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className={
        hideTrigger
          ? 'fixed top-12 left-2.5 z-40'
          : 'relative flex flex-col items-start shrink-0'
      }
    >
      {!hideTrigger && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-bold shadow-lg transition cursor-pointer ${
            open
              ? 'bg-sky-500 text-slate-950 border-sky-300'
              : 'bg-[#090d16]/90 hover:bg-[#111827] text-slate-100 border-sky-400/35'
          }`}
          title={isEn ? 'Online Players & Meet Up' : 'Pemain Online & Main Bareng'}
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          <Users className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isEn ? 'Online' : 'Pemain'}: {sameWorldPlayers.length + (isSignedIn ? 1 : 0)}
          </span>
        </button>
      )}

      {open && (
        <div
          className={`${
            hideTrigger ? 'relative' : 'absolute left-0 top-full mt-1.5 z-40'
          } w-[min(92vw,310px)] bg-[#0b1220]/95 backdrop-blur-md border border-sky-400/35 rounded-2xl p-3 shadow-2xl text-white space-y-3`}
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <div>
              <div className="text-xs font-extrabold text-sky-300 uppercase tracking-wider">
                {isEn ? 'Online Multiplayer' : 'Main Bareng Online'}
              </div>
              <div className="text-[10px] text-slate-400">
                {hud.worldMode === 'adventure_city'
                  ? isEn
                    ? 'Adventure City · Live Sync'
                    : 'Adventure City (Kota Utama) · Live'
                  : `${hud.activePersonalCity?.name || 'Kota Pribadi'} · Live`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {!isSignedIn ? (
            <div className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-2 text-xs">
              <p className="text-slate-300 leading-relaxed">
                {isEn
                  ? 'Sign in with Google so other players in Adventure City can see your character and play together in real time!'
                  : 'Masuk dengan Google agar kamu dan pemain lain saling melihat karakter 3D dan bisa main bareng di Adventure City!'}
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="w-full py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-extrabold text-xs cursor-pointer"
              >
                {isEn ? 'Sign In with Google' : 'Masuk dengan Google'}
              </button>
            </div>
          ) : !isVerified ? (
            <div className="bg-amber-500/15 border border-amber-400/35 rounded-xl p-2.5 text-[11px] text-amber-200">
              {isEn
                ? 'Verify your Google email account to broadcast your live position.'
                : 'Akun Google perlu verifikasi email untuk tampil secara live.'}
            </div>
          ) : (
            <>
              {syncError && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 p-2.5 text-[11px] text-rose-200 leading-snug">
                  {syncError}
                </div>
              )}

              {/* Online Player List */}
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                {onlinePlayers.length === 0 ? (
                  <div className="rounded-xl bg-white/5 border border-white/10 p-3 text-[11px] text-slate-400 text-center">
                    {isEn
                      ? 'No other players online right now. Share city7-adv.web.app with a friend to play together!'
                      : 'Belum ada pemain lain yang online saat ini. Ajak teman buka game yang sama untuk langsung ketemu di kota utama!'}
                  </div>
                ) : (
                  onlinePlayers.map((p) => {
                    const sameWorld =
                      p.worldMode === hud.worldMode &&
                      (hud.worldMode === 'adventure_city' || p.cityId === localCityId);
                    const dist = sameWorld
                      ? Math.round(Math.hypot(p.x - hud.playerPos.x, p.z - hud.playerPos.z))
                      : null;

                    return (
                      <div
                        key={p.uid}
                        className="rounded-xl bg-slate-900/90 border border-white/10 p-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate flex items-center gap-1.5">
                            <span className="truncate">{p.displayName}</span>
                            <span className="text-[10px] font-mono text-amber-300 shrink-0">
                              Lv.{p.level}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1 truncate">
                            <MapPin className="w-2.5 h-2.5 text-cyan-400 shrink-0" />
                            <span>
                              {p.worldMode === 'adventure_city'
                                ? dist !== null
                                  ? `Adventure City · ${dist}m`
                                  : 'Adventure City'
                                : isEn
                                ? 'In Personal City'
                                : 'Di Kota Pribadi'}
                            </span>
                          </div>
                        </div>

                        {sameWorld && (
                          <button
                            type="button"
                            onClick={() => {
                              onTeleportToPlayer(p);
                              setOpen(false);
                            }}
                            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-[10px] flex items-center gap-1 cursor-pointer"
                            title={isEn ? 'Teleport next to player' : 'Samperin / Teleport ke dekat teman'}
                          >
                            <Navigation className="w-3 h-3" />
                            <span>{isEn ? 'Meet' : 'Samperin'}</span>
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Quick Chat / Floating Bubble */}
              <div className="border-t border-white/10 pt-2.5 space-y-2">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">
                  <MessageCircle className="w-3 h-3 text-emerald-400" />
                  <span>{isEn ? 'Quick Chat Bubble' : 'Chat / Sapa Pemain Sekitar'}</span>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {QUICK_EMOTES.map((msg) => (
                    <button
                      key={msg}
                      type="button"
                      onClick={() => onSendChat(msg)}
                      className="px-2 py-1 rounded-lg bg-white/5 hover:bg-emerald-500/20 border border-white/10 text-[10px] text-left text-slate-200 truncate transition cursor-pointer"
                    >
                      {msg}
                    </button>
                  ))}
                </div>
                <form onSubmit={handleSubmitChat} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    maxLength={60}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => e.stopPropagation()}
                    placeholder={isEn ? 'Type short message...' : 'Tulis pesan singkat...'}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="submit"
                    className="p-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                    title={isEn ? 'Send' : 'Kirim'}
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
