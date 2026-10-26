import React, { useEffect, useRef, useState } from 'react';
import {
  Car,
  Compass,
  Fish,
  Fuel,
  Gamepad2,
  Map as MapIcon,
  Pause,
  Play,
  RotateCcw,
  Settings,
  ShoppingBag,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  Wrench,
  ChevronDown,
  ChevronUp,
  Camera,
  CheckCircle2,
  AlertTriangle,
  Package,
  X,
} from 'lucide-react';
import { GameEngine } from './game/GameEngine';
import { GameHUDState, VEHICLE_SPECS, VehicleType } from './game/types';
import { loadGameData } from './game/SaveManager';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [hud, setHud] = useState<GameHUDState | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [settingsState, setSettingsState] = useState(() => loadGameData().settings);

  // Virtual Joystick state for mobile/touch
  const joystickRef = useRef<HTMLDivElement | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyPointerId = useRef<number | null>(null);

  // Camera Drag rotation on viewport
  const camPointerId = useRef<number | null>(null);
  const lastCamPos = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!canvasMountRef.current) return;
    const engine = new GameEngine(canvasMountRef.current, (newState) => {
      setHud(newState);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Camera look drag handlers on the 3D viewport
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== null) return;
    camPointerId.current = e.pointerId;
    lastCamPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lastCamPos.current.x;
    const dy = e.clientY - lastCamPos.current.y;
    lastCamPos.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.rotateCameraByDelta(dx, dy);
  };

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current === e.pointerId) {
      camPointerId.current = null;
    }
  };

  // Virtual Joystick Pointer Events (Zero stuck input)
  const handleJoystickStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    updateJoystickByEvent(e);
  };

  const handleJoystickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystickByEvent(e);
  };

  const handleJoystickEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerId.current = null;
    setJoyKnob({ x: 0, y: 0 });
    if (engineRef.current) {
      engineRef.current.input.forward = 0;
      engineRef.current.input.right = 0;
    }
  };

  const updateJoystickByEvent = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joystickRef.current || !engineRef.current) return;
    const rect = joystickRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width / 2 - 12;

    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }

    setJoyKnob({ x: dx, y: dy });
    engineRef.current.input.right = Number((dx / maxR).toFixed(2));
    engineRef.current.input.forward = Number((-dy / maxR).toFixed(2));
  };

  const formatClock = (timeOfDay: number) => {
    const hrs = Math.floor(timeOfDay) % 24;
    const mins = Math.floor((timeOfDay % 1) * 60);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  };

  if (hud?.webglError) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#090d16] p-6 text-center">
        <div className="max-w-md bg-[#111827] border border-red-500/40 rounded-2xl p-6 space-y-4">
          <AlertTriangle className="w-12 h-12 text-red-400 mx-auto" />
          <h1 className="text-xl font-bold font-display text-white">WebGL Tidak Tersedia</h1>
          <p className="text-sm text-slate-300">{hud.webglError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#090d16] select-none">
      {/* Isolated WebGL Canvas Container */}
      <div
        ref={canvasMountRef}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerUp}
        onPointerCancel={handleViewportPointerUp}
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* Top Navigation & Status Bar (Strict 3-Zone Contract) */}
      {hud && (
        <header className="fixed top-0 left-0 right-0 z-20 flex items-center justify-between gap-4 px-4 py-2.5 bg-[#090d16]/90 border-b border-white/10">
          {/* Zone 1: Single text wordmark */}
          <button
            onClick={() => engineRef.current?.toggleModal('none')}
            className="text-base md:text-lg font-bold font-display tracking-wide text-white whitespace-nowrap shrink-0"
          >
            MINI LIFE CITY
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-300">
            <button
              onClick={() => engineRef.current?.toggleModal('map')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                hud.activeModal === 'map' ? 'text-amber-400 font-semibold' : ''
              }`}
            >
              Peta Kota
            </button>
            <button
              onClick={() => engineRef.current?.toggleModal('inventory')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                hud.activeModal === 'inventory' ? 'text-amber-400 font-semibold' : ''
              }`}
            >
              Inventaris ({hud.inventory.length})
            </button>
            <button
              onClick={() => engineRef.current?.toggleModal('shop')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                hud.activeModal === 'shop' ? 'text-amber-400 font-semibold' : ''
              }`}
            >
              Toko Mobil
            </button>
            <button
              onClick={() => engineRef.current?.toggleModal('controls')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                hud.activeModal === 'controls' ? 'text-amber-400 font-semibold' : ''
              }`}
            >
              Panduan Kontrol
            </button>
            <button
              onClick={() => engineRef.current?.toggleModal('settings')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                hud.activeModal === 'settings' ? 'text-amber-400 font-semibold' : ''
              }`}
            >
              Pengaturan
            </button>
          </nav>

          {/* Zone 3: Primary Telemetry & Pause Action */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="text-xs font-mono-num text-slate-300 whitespace-nowrap">
              <span className="text-emerald-400 font-bold">${hud.money}</span>
              <span className="mx-1.5 text-slate-600">·</span>
              <span>{formatClock(hud.timeOfDay)}</span>
            </div>
            {hud.started && (
              <button
                onClick={() => engineRef.current?.togglePause()}
                className="px-3 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 rounded-lg hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                {hud.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                <span>{hud.paused ? 'Lanjut' : 'Jeda'}</span>
              </button>
            )}
          </div>
        </header>
      )}

      {/* Active Mission & Status Banner (Top-Left below Header, Compact) */}
      {hud && hud.started && !hud.paused && (
        <div className="fixed top-14 left-4 z-10 pointer-events-none flex flex-col gap-2 max-w-xs sm:max-w-sm">
          {hud.activeMission && (
            <div className="bg-[#090d16]/85 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs">
              <div className="text-amber-400 font-semibold font-display tracking-wide flex items-center justify-between gap-2">
                <span>{hud.activeMission.title}</span>
                <span className="font-mono-num text-emerald-400">+${hud.activeMission.reward}</span>
              </div>
              <p className="text-slate-300 mt-0.5 leading-snug">{hud.activeMission.description}</p>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400 font-mono-num">
                <span>
                  Progres: {Math.floor(hud.activeMission.progress)} / {hud.activeMission.goal}
                </span>
                <span>
                  Posisi: ({hud.playerPos.x}, {hud.playerPos.z})
                </span>
              </div>
            </div>
          )}

          {hud.hasDeliveryPackage && (
            <div className="bg-amber-500/90 text-slate-950 font-semibold text-xs px-3 py-1.5 rounded-lg flex items-center gap-2">
              <Package className="w-4 h-4 shrink-0" />
              <span>Membawa Paket Minimarket → Antar ke Bengkel Kota!</span>
            </div>
          )}

          {hud.trainWarning && (
            <div className="bg-red-600/90 text-white font-semibold text-xs px-3 py-1.5 rounded-lg flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>PERINGATAN: Kereta Api Melintas di Jalur Utara!</span>
            </div>
          )}
        </div>
      )}

      {/* Real-Time Live Mini-Map & GPS Road Navigation HUD (Top-Right Corner) */}
      {hud && hud.started && !hud.paused && (
        <div className="fixed top-14 right-4 z-20 flex flex-col items-end gap-1.5">
          <div className="relative w-36 h-36 sm:w-44 sm:h-44 rounded-2xl bg-[#090d16]/90 border border-white/20 p-1.5 shadow-2xl backdrop-blur-md overflow-hidden">
            {/* Compass Heading Indicator */}
            <div className="absolute top-2 left-2 z-10 flex items-center gap-1 text-[10px] font-mono-num font-bold text-amber-400 bg-black/60 px-1.5 py-0.5 rounded">
              <Compass className="w-3 h-3 text-amber-400" />
              <span>
                {Math.abs(hud.playerPos.rot) < 0.8
                  ? 'U (N)'
                  : Math.abs(hud.playerPos.rot - Math.PI / 2) < 0.8
                  ? 'B (W)'
                  : Math.abs(hud.playerPos.rot + Math.PI / 2) < 0.8
                  ? 'T (E)'
                  : 'S (S)'}
              </span>
            </div>

            {/* GPS Distance to Objective */}
            {hud.activeMission?.targetPos && (
              <div className="absolute top-2 right-2 z-10 text-[10px] font-mono-num font-bold text-emerald-400 bg-black/60 px-1.5 py-0.5 rounded">
                {Math.round(
                  Math.hypot(
                    hud.playerPos.x - hud.activeMission.targetPos.x,
                    hud.playerPos.z - hud.activeMission.targetPos.z
                  )
                )}m
              </div>
            )}

            {/* Minimap Map Ground */}
            {/* Minimap Map Ground (World coordinate range: -125 to +125 = total span 250) */}
            <div className="relative w-full h-full bg-[#1b3a2a] rounded-xl overflow-hidden border border-white/10">
              {/* Outer Ring Highway Loop at +/- 105: mapped as (105 + 125) / 250 = 92%, (-105 + 125) / 250 = 8% */}
              {/* North Ring (Z = -105) */}
              <div style={{ top: '8%', left: '8%', width: '84%', height: '5%' }} className="absolute bg-slate-600 rounded-sm" />
              {/* South Ring (Z = +105) */}
              <div style={{ top: '88%', left: '8%', width: '84%', height: '5%' }} className="absolute bg-slate-600 rounded-sm" />
              {/* West Ring (X = -105) */}
              <div style={{ left: '8%', top: '8%', width: '5%', height: '84%' }} className="absolute bg-slate-600 rounded-sm" />
              {/* East Ring (X = +105) */}
              <div style={{ left: '88%', top: '8%', width: '5%', height: '84%' }} className="absolute bg-slate-600 rounded-sm" />

              {/* Inner Road Grid (X = -40, 0, +40; Z = -40, 0, +40) */}
              {/* X = -40: (85/250) = 34% */}
              <div style={{ left: '34%', top: '8%', width: '4%', height: '84%' }} className="absolute bg-slate-700" />
              {/* X = 0: (125/250) = 50% */}
              <div style={{ left: '48%', top: '8%', width: '4%', height: '84%' }} className="absolute bg-slate-700" />
              {/* X = +40: (165/250) = 66% */}
              <div style={{ left: '64%', top: '8%', width: '4%', height: '84%' }} className="absolute bg-slate-700" />

              {/* Z = -40: 34% */}
              <div style={{ top: '34%', left: '8%', height: '4%', width: '84%' }} className="absolute bg-slate-700" />
              {/* Z = 0: 50% */}
              <div style={{ top: '48%', left: '8%', height: '4%', width: '84%' }} className="absolute bg-slate-700" />
              {/* Z = +40: 66% */}
              <div style={{ top: '64%', left: '8%', height: '4%', width: '84%' }} className="absolute bg-slate-700" />

              {/* Lake Basin (Safely east at X=108, Z=20 -> 93%, 58%) */}
              <div
                style={{ left: '92%', top: '58%', width: '22%', height: '22%' }}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-500/80"
              />
              {/* River under bridge (X=95, Z=-40 -> 88%, 34%) */}
              <div
                style={{ left: '76%', top: '34%', width: '24%', height: '4%' }}
                className="absolute bg-sky-500/70"
              />

              {/* Railway Line (Z = -70 -> 22%) */}
              <div
                style={{ top: '22%', left: '4%', width: '92%', height: '2%' }}
                className="absolute bg-amber-500/70"
              />

              {/* Railway Mountain Tunnels at West & East ends of the track */}
              <div
                style={{ left: '1%', top: '19%', width: '5%', height: '8%' }}
                className="absolute bg-slate-900 border border-amber-400 rounded-sm"
                title="Terowongan Rel Barat"
              />
              <div
                style={{ right: '1%', top: '19%', width: '5%', height: '8%' }}
                className="absolute bg-slate-900 border border-amber-400 rounded-sm"
                title="Terowongan Rel Timur"
              />

              {/* Southern Coastal Beach & Ocean Waters (Z = 115 to 146) */}
              <div
                style={{ top: '88%', left: '6%', width: '88%', height: '4%' }}
                className="absolute bg-amber-300/85 rounded-sm"
                title="Pantai Pasir Emas"
              />
              <div
                style={{ top: '92%', left: '4%', width: '92%', height: '8%' }}
                className="absolute bg-cyan-500/90 rounded-b-md"
                title="Wilayah Perairan Pantai & JetSki"
              />
              {/* Beach Fishing Pier at X = 0 (Center 48.5%) */}
              <div
                style={{ left: '48.5%', top: '87%', width: '3%', height: '9%' }}
                className="absolute bg-amber-800 border-x border-amber-950"
                title="Dermaga Mancing Pantai"
              />
              {/* JetSki icon at X = 8 (53%), Z = 133 (94%) */}
              <div
                style={{ left: '54%', top: '94%' }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-cyan-200 border border-white shadow"
                title="JetSki Parkir di Perairan Pantai"
              />

              {/* 2 Road Departure Tunnels */}
              {/* West Tunnel (X = -112, Z = 0) */}
              <div
                style={{ left: '3%', top: '47%', width: '6%', height: '6%' }}
                className="absolute bg-slate-900 border border-amber-400 rounded"
                title="Terowongan Barat Keluar Kota"
              />
              {/* North Tunnel (X = 0, Z = -112) */}
              <div
                style={{ left: '47%', top: '3%', width: '6%', height: '6%' }}
                className="absolute bg-slate-900 border border-amber-400 rounded"
                title="Terowongan Utara Keluar Kota"
              />

              {/* Active Mission GPS Waypoint Ping (Gold Star Pin) */}
              {hud.activeMission?.targetPos && (
                <div
                  style={{
                    left: `${Math.max(4, Math.min(96, ((hud.activeMission.targetPos.x + 125) / 250) * 100))}%`,
                    top: `${Math.max(4, Math.min(96, ((hud.activeMission.targetPos.z + 125) / 250) * 100))}%`,
                  }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 z-10 w-3.5 h-3.5 rounded-full bg-amber-400 border border-white animate-bounce shadow-md"
                  title={hud.activeMission.title}
                />
              )}

              {/* Real-time Player Position & Direction Arrow (Active GPS Tracker) */}
              <div
                style={{
                  left: `${Math.max(3, Math.min(97, ((hud.playerPos.x + 125) / 250) * 100))}%`,
                  top: `${Math.max(3, Math.min(97, ((hud.playerPos.z + 125) / 250) * 100))}%`,
                  transform: `translate(-50%, -50%) rotate(${-hud.playerPos.rot + Math.PI}rad)`,
                }}
                className="absolute z-20 w-4 h-4 flex items-center justify-center pointer-events-none transition-all duration-75"
              >
                <div className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-b-[9px] border-b-cyan-300 drop-shadow-[0_0_4px_rgba(6,182,212,0.9)]" />
              </div>
            </div>

            {/* Bottom Label on MiniMap */}
            <div className="mt-1 flex items-center justify-between text-[10px] text-slate-300 font-mono-num px-1">
              <span className="truncate max-w-[100px] text-slate-400">
                X:{hud.playerPos.x} Z:{hud.playerPos.z}
              </span>
              <button
                onClick={() => engineRef.current?.toggleModal('map')}
                className="text-amber-400 hover:text-white font-bold cursor-pointer"
              >
                PETA (M)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification Banner (Top-Center) */}
      {hud?.notification && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none bg-[#0f172a]/95 border border-amber-400/50 text-white px-4 py-2.5 rounded-xl shadow-lg text-xs md:text-sm font-medium flex items-center gap-2 whitespace-nowrap">
          <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{hud.notification}</span>
        </div>
      )}

      {/* Interactive Contextual Prompt Banner (Above Bottom Dock) */}
      {hud && hud.started && !hud.paused && (hud.nearbyPrompt || hud.fishingState !== 'idle') && (
        <div className="fixed bottom-32 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2">
          {hud.fishingState === 'waiting' && (
            <div className="bg-[#090d16]/90 border border-sky-400/40 text-sky-200 px-4 py-2 rounded-xl text-xs md:text-sm font-medium">
              Menunggu ikan menggigit umpan... Tetap tenang di dermaga.
            </div>
          )}

          {hud.fishingState === 'biting' && (
            <button
              onClick={() => engineRef.current?.triggerFishingAction()}
              className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold font-display px-6 py-3 rounded-xl shadow-xl text-sm md:text-base flex items-center gap-2 cursor-pointer"
            >
              <Fish className="w-5 h-5" />
              <span>IKAN MENGGIGIT! TEKAN TARik PANCING SEKARANG!</span>
            </button>
          )}

          {hud.fishingState === 'idle' && hud.nearbyPrompt && (
            <button
              onClick={() => engineRef.current?.triggerPrimaryInteract()}
              className="bg-[#090d16]/90 hover:bg-[#1e293b] border border-amber-400/50 text-white px-4 py-2 rounded-xl text-xs md:text-sm font-medium transition-colors cursor-pointer"
            >
              {hud.nearbyPrompt}
            </button>
          )}
        </div>
      )}

      {/* Mobile Touch Virtual Joystick (Bottom-Left) & Action Pad (Bottom-Right) */}
      {hud && hud.started && !hud.paused && (
        <>
          {/* Left Virtual Joystick */}
          <div
            ref={joystickRef}
            onPointerDown={handleJoystickStart}
            onPointerMove={handleJoystickMove}
            onPointerUp={handleJoystickEnd}
            onPointerCancel={handleJoystickEnd}
            className="fixed bottom-24 left-5 z-20 w-28 h-28 rounded-full bg-[#090d16]/75 border-2 border-white/20 flex items-center justify-center touch-none"
          >
            <div
              style={{
                transform: `translate3d(${joyKnob.x}px, ${joyKnob.y}px, 0)`,
              }}
              className="w-11 h-11 rounded-full bg-amber-400/90 shadow-md pointer-events-none"
            />
          </div>

          {/* Right Touch Action Buttons (Walking vs Driving Mode) */}
          <div className="fixed bottom-24 right-5 z-20 flex flex-col items-end gap-2">
            <div className="flex items-center gap-2">
              {(hud.canFish || hud.fishingState !== 'idle') && !hud.inVehicle && (
                <button
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    engineRef.current?.triggerFishingAction();
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-sky-500 active:bg-sky-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md"
                >
                  <Fish className="w-4 h-4" />
                  <span>{hud.fishingState === 'biting' ? 'TARIK!' : 'Pancing'}</span>
                </button>
              )}

              {(hud.canEnterVehicle || hud.nearbyPrompt) && (
                <button
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    engineRef.current?.triggerPrimaryInteract();
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-amber-400 active:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md"
                >
                  <Car className="w-4 h-4" />
                  <span>{hud.inVehicle ? 'Keluar (E)' : 'Interaksi (E)'}</span>
                </button>
              )}
            </div>

            {!hud.inVehicle ? (
              <div className="flex items-center gap-2">
                <button
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (engineRef.current) engineRef.current.input.sprint = true;
                  }}
                  onPointerUp={() => {
                    if (engineRef.current) engineRef.current.input.sprint = false;
                  }}
                  onPointerLeave={() => {
                    if (engineRef.current) engineRef.current.input.sprint = false;
                  }}
                  className="w-14 h-12 rounded-xl bg-[#090d16]/85 border border-white/20 active:bg-white/20 text-white text-xs font-semibold"
                >
                  Lari
                </button>
                <button
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (engineRef.current) engineRef.current.input.jump = true;
                  }}
                  onPointerUp={() => {
                    if (engineRef.current) engineRef.current.input.jump = false;
                  }}
                  onPointerLeave={() => {
                    if (engineRef.current) engineRef.current.input.jump = false;
                  }}
                  className="w-16 h-12 rounded-xl bg-emerald-500 active:bg-emerald-400 text-slate-950 text-xs font-bold"
                >
                  Lompat
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (engineRef.current) engineRef.current.input.right = -1;
                  }}
                  onPointerUp={() => {
                    if (engineRef.current) engineRef.current.input.right = 0;
                  }}
                  onPointerLeave={() => {
                    if (engineRef.current) engineRef.current.input.right = 0;
                  }}
                  className="w-12 h-12 rounded-xl bg-[#090d16]/85 border border-white/20 active:bg-white/20 text-white text-xs font-bold"
                >
                  ◀
                </button>
                <button
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (engineRef.current) engineRef.current.input.right = 1;
                  }}
                  onPointerUp={() => {
                    if (engineRef.current) engineRef.current.input.right = 0;
                  }}
                  onPointerLeave={() => {
                    if (engineRef.current) engineRef.current.input.right = 0;
                  }}
                  className="w-12 h-12 rounded-xl bg-[#090d16]/85 border border-white/20 active:bg-white/20 text-white text-xs font-bold"
                >
                  ▶
                </button>
                <button
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (engineRef.current) {
                      engineRef.current.input.brake = true;
                      engineRef.current.input.forward = -1;
                    }
                  }}
                  onPointerUp={() => {
                    if (engineRef.current) {
                      engineRef.current.input.brake = false;
                      engineRef.current.input.forward = 0;
                    }
                  }}
                  onPointerLeave={() => {
                    if (engineRef.current) {
                      engineRef.current.input.brake = false;
                      engineRef.current.input.forward = 0;
                    }
                  }}
                  className="w-14 h-12 rounded-xl bg-red-500 active:bg-red-400 text-white text-xs font-bold"
                >
                  REM/R
                </button>
                <button
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (engineRef.current) engineRef.current.input.forward = 1;
                  }}
                  onPointerUp={() => {
                    if (engineRef.current) engineRef.current.input.forward = 0;
                  }}
                  onPointerLeave={() => {
                    if (engineRef.current) engineRef.current.input.forward = 0;
                  }}
                  className="w-16 h-12 rounded-xl bg-emerald-500 active:bg-emerald-400 text-slate-950 text-xs font-bold"
                >
                  GAS
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* Unified Collapsible Bottom Control Dock (Three.js Spatial Ergonomic Standard) */}
      {hud && hud.started && (
        <div
          style={{
            bottom: '12px',
            left: '50%',
            transform: `translateX(-50%) translateY(${hud.dockCollapsed ? 'calc(100% - 28px)' : '0'})`,
            maxWidth: 'min(940px, 94vw)',
          }}
          className="fixed z-20 w-full transition-transform duration-200 flex flex-col items-center"
        >
          {/* Collapse / Expand Handle */}
          <button
            onClick={() => engineRef.current?.toggleDockCollapse()}
            className="px-3 py-1 rounded-t-lg bg-[#090d16]/90 border-t border-x border-white/15 text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            {hud.dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Tampilkan Panel (H)</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Sembunyikan Panel (H)</span>
              </>
            )}
          </button>

          {/* Main Dock Bar */}
          <div className="w-full bg-[#090d16]/95 border border-white/15 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-2xl">
            {/* Vehicle Telemetry or Player Walking Status */}
            <div className="flex items-center gap-4">
              {hud.inVehicle ? (
                <div className="flex items-center gap-4 text-xs">
                  <div>
                    <div className="text-[10px] text-slate-400">{hud.activeVehicleName}</div>
                    <div className="text-lg font-bold font-mono-num text-amber-400 leading-none">
                      {hud.speedKmh} <span className="text-xs font-normal text-slate-300">KM/H</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-300 font-mono-num">
                    <Fuel className="w-3.5 h-3.5 text-amber-400" />
                    <span>{hud.fuel}%</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-300 font-mono-num">
                    <Wrench className="w-3.5 h-3.5 text-sky-400" />
                    <span>{hud.vehicleHealth}%</span>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <Compass className="w-4 h-4 text-amber-400" />
                  <span>Mode Jalan Kaki · Geser layar untuk memutar kamera</span>
                </div>
              )}
            </div>

            {/* Quick Action Dock Buttons */}
            <div className="flex items-center gap-1.5 overflow-x-auto">
              <button
                onClick={() => engineRef.current?.cycleCameraMode()}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-amber-400" />
                <span>Kamera (C)</span>
              </button>

              <button
                onClick={() => engineRef.current?.toggleModal('map')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MapIcon className="w-3.5 h-3.5 text-emerald-400" />
                <span>Peta & Misi (M)</span>
              </button>

              <button
                onClick={() => engineRef.current?.toggleModal('inventory')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Fish className="w-3.5 h-3.5 text-sky-400" />
                <span>Ikan ({hud.inventory.length})</span>
              </button>

              <button
                onClick={() => engineRef.current?.toggleModal('shop')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-purple-400" />
                <span>Garasi Mobil</span>
              </button>

              <button
                onClick={() => engineRef.current?.toggleModal('settings')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-slate-300" />
                <span>Opsi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Peta Kota (Interactive Minimap) & Daftar 10 Misi */}
      {hud && hud.activeModal === 'map' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-[#0f172a] border border-white/15 rounded-2xl max-w-3xl w-full p-5 max-h-[88vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-lg font-bold font-display text-white">
                Peta Kota & Daftar Misi Petualangan
              </h2>
              <button
                onClick={() => engineRef.current?.toggleModal('none')}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Interactive 2D Radar Map */}
              <div className="bg-[#090d16] border border-white/10 rounded-xl p-3 flex flex-col items-center">
                <div className="relative w-64 h-64 bg-[#1e3a2f] rounded-lg overflow-hidden border border-white/10">
                  {/* Lake East */}
                  <div
                    style={{ left: '75%', top: '56%', width: '28%', height: '28%' }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-500/70"
                  />
                  {/* River & Bridge */}
                  <div
                    style={{ left: '55%', top: '34%', width: '45%', height: '7%' }}
                    className="absolute bg-sky-500/60"
                  />
                  {/* Roads */}
                  <div style={{ left: '36%', top: 0, width: '4%', height: '100%' }} className="absolute bg-slate-700" />
                  <div style={{ left: '50%', top: 0, width: '4%', height: '100%' }} className="absolute bg-slate-700" />
                  <div style={{ left: '64%', top: 0, width: '4%', height: '100%' }} className="absolute bg-slate-700" />
                  <div style={{ top: '36%', left: 0, height: '4%', width: '100%' }} className="absolute bg-slate-700" />
                  <div style={{ top: '50%', left: 0, height: '4%', width: '100%' }} className="absolute bg-slate-700" />
                  <div style={{ top: '64%', left: 0, height: '4%', width: '100%' }} className="absolute bg-slate-700" />
                  {/* Railway Track North */}
                  <div style={{ top: '25%', left: 0, height: '2%', width: '100%' }} className="absolute bg-amber-500/70" />
                  {/* Railway Tunnels */}
                  <div style={{ top: '23%', left: 0, width: '4%', height: '6%' }} className="absolute bg-slate-900 border border-amber-400" title="Terowongan Rel Barat" />
                  <div style={{ top: '23%', right: 0, width: '4%', height: '6%' }} className="absolute bg-slate-900 border border-amber-400" title="Terowongan Rel Timur" />

                  {/* Southern Beach & Ocean Water */}
                  <div style={{ bottom: '4%', left: 0, width: '100%', height: '5%' }} className="absolute bg-amber-300/80" />
                  <div style={{ bottom: 0, left: 0, width: '100%', height: '5%' }} className="absolute bg-cyan-500/80" />
                  <div style={{ bottom: 0, left: '48%', width: '4%', height: '9%' }} className="absolute bg-amber-800" />

                  {/* Key Landmarks */}
                  <div style={{ left: '76%', top: '58%' }} className="absolute -translate-x-1/2 -translate-y-1/2 text-[9px] font-bold text-sky-200 bg-sky-900/90 px-1 rounded">
                    Danau
                  </div>
                  <div style={{ left: '50%', top: '93%' }} className="absolute -translate-x-1/2 -translate-y-1/2 text-[9px] font-bold text-cyan-200 bg-cyan-950/90 px-1 rounded shadow">
                    Pantai & JetSki
                  </div>
                  <div style={{ left: '30%', top: '44%' }} className="absolute -translate-x-1/2 -translate-y-1/2 text-[9px] font-bold text-red-200 bg-red-900/90 px-1 rounded">
                    Bensin
                  </div>
                  <div style={{ left: '42%', top: '69%' }} className="absolute -translate-x-1/2 -translate-y-1/2 text-[9px] font-bold text-amber-200 bg-amber-900/90 px-1 rounded">
                    Bengkel
                  </div>
                  <div style={{ left: '70%', top: '66%' }} className="absolute -translate-x-1/2 -translate-y-1/2 text-[9px] font-bold text-cyan-200 bg-cyan-900/90 px-1 rounded">
                    Pasar Ikan
                  </div>
                  <div style={{ left: '71%', top: '36%' }} className="absolute -translate-x-1/2 -translate-y-1/2 text-[9px] font-bold text-emerald-200 bg-emerald-900/90 px-1 rounded">
                    Jembatan
                  </div>
                  <div style={{ left: '16%', top: '16%' }} className="absolute -translate-x-1/2 -translate-y-1/2 text-[9px] font-bold text-yellow-200 bg-yellow-900/90 px-1 rounded">
                    Rahasia
                  </div>

                  {/* Player Position Marker */}
                  <div
                    style={{
                      left: `${50 + (hud.playerPos.x / 280) * 100}%`,
                      top: `${50 + (hud.playerPos.z / 280) * 100}%`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-slate-950 shadow"
                    title="Posisi Pemain"
                  />
                </div>
                <p className="text-xs text-slate-400 mt-2">
                  Titik Kuning = Posisi Kamu ({hud.playerPos.x}, {hud.playerPos.z})
                </p>
              </div>

              {/* 10 Missions List */}
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {hud.missions.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-xl border text-xs ${
                      m.completed
                        ? 'bg-emerald-950/30 border-emerald-500/30 text-slate-300'
                        : 'bg-[#090d16] border-white/10 text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span>{m.title}</span>
                      <span className="font-mono-num text-emerald-400">
                        {m.completed ? 'SELESAI ✓' : `+$${m.reward}`}
                      </span>
                    </div>
                    <p className="text-slate-400 mt-0.5">{m.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Fish Inventory */}
      {hud && hud.activeModal === 'inventory' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-[#0f172a] border border-white/15 rounded-2xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-lg font-bold font-display text-white">
                Inventaris Hasil Tangkapan Ikan ({hud.inventory.length})
              </h2>
              <button
                onClick={() => engineRef.current?.toggleModal('none')}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {hud.inventory.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center">
                Belum ada ikan yang ditangkap. Pergilah ke Dermaga Danau Biru di bagian Timur (X: 75, Z: 22) lalu tekan tombol Memancing!
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {hud.inventory.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between bg-[#090d16] border border-white/10 px-3.5 py-2.5 rounded-xl text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white">{item.name}</div>
                      <div className="text-slate-400">
                        Kelangkaan: {item.rarity} · Berat: {item.weight} kg
                      </div>
                    </div>
                    <div className="font-mono-num font-bold text-emerald-400">${item.price}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="text-xs text-slate-400 border-t border-white/10 pt-3 flex items-center justify-between">
              <span>Jual ikan di Pasar Ikan dekat Danau (X: 58, Z: 45)</span>
              <span className="font-mono-num text-white font-semibold">
                Total Nilai: ${hud.inventory.reduce((s, f) => s + f.price, 0)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Car Dealership / Garasi Kendaraan */}
      {hud && hud.activeModal === 'shop' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-[#0f172a] border border-white/15 rounded-2xl max-w-xl w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h2 className="text-lg font-bold font-display text-white">Showroom & Garasi Kendaraan</h2>
                <p className="text-xs text-slate-400">Pilih kendaraan untuk dipanggil langsung ke dekat posisimu</p>
              </div>
              <button
                onClick={() => engineRef.current?.toggleModal('none')}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(Object.keys(VEHICLE_SPECS) as VehicleType[]).map((vKey) => {
                const spec = VEHICLE_SPECS[vKey];
                const isOwned = hud.ownedVehicles.includes(vKey);
                return (
                  <div
                    key={spec.id}
                    className="bg-[#090d16] border border-white/10 rounded-xl p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold text-sm text-white">{spec.name}</div>
                      <div className="text-xs text-slate-400 mt-1 font-mono-num">
                        Kecepatan Maks: {spec.maxSpeed} KM/H
                      </div>
                    </div>
                    <button
                      onClick={() => engineRef.current?.buyOrSpawnVehicle(vKey)}
                      className={`w-full py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        isOwned
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                          : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                      }`}
                    >
                      {isOwned ? 'Panggil Kendaraan (Gratis)' : `Beli & Panggil ($${spec.price})`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Controls Guide */}
      {hud && hud.activeModal === 'controls' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-[#0f172a] border border-white/15 rounded-2xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-lg font-bold font-display text-white">Panduan Kontrol PC & Mobile</h2>
              <button
                onClick={() => engineRef.current?.toggleModal('none')}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs text-slate-300">
              <p><strong className="text-white">W, A, S, D / Panah:</strong> Berjalan atau Mengemudi (Gas, Rem, Belok)</p>
              <p><strong className="text-white">Spasi (Space):</strong> Melompat (Saat jalan kaki) / Rem Tangan (Saat mengemudi)</p>
              <p><strong className="text-white">Shift:</strong> Berlari Cepat (Sprint)</p>
              <p><strong className="text-white">E (Interaksi):</strong> Masuk/Keluar Mobil, Memancing, Jual Ikan, Isi Bensin, Ambil Paket</p>
              <p><strong className="text-white">F:</strong> Melempar / Menarik Alat Pancing di Danau</p>
              <p><strong className="text-white">C:</strong> Ganti Sudut Kamera (Third-Person, Jauh, Kap Mobil)</p>
              <p><strong className="text-white">M:</strong> Buka Peta Kota & Daftar Misi</p>
              <p><strong className="text-white">Drag Mouse / Sentuhan Layar:</strong> Memutar Kamera 360 Derajat</p>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Settings & Save Reset */}
      {hud && hud.activeModal === 'settings' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-[#0f172a] border border-white/15 rounded-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-lg font-bold font-display text-white">Pengaturan Permainan</h2>
              <button
                onClick={() => engineRef.current?.toggleModal('none')}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between bg-[#090d16] p-3 rounded-xl border border-white/10">
                <span className="text-white font-medium">Efek Suara (Web Audio Synthesizer)</span>
                <button
                  onClick={() => {
                    const next = !settingsState.soundEnabled;
                    setSettingsState({ ...settingsState, soundEnabled: next });
                    engineRef.current?.updateSettings({ soundEnabled: next });
                  }}
                  className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 ${
                    settingsState.soundEnabled ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {settingsState.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  <span>{settingsState.soundEnabled ? 'Aktif' : 'Mati'}</span>
                </button>
              </div>

              <div className="flex items-center justify-between bg-[#090d16] p-3 rounded-xl border border-white/10">
                <span className="text-white font-medium">Kualitas Bayangan Grafis</span>
                <div className="flex items-center gap-1">
                  {(['low', 'high'] as const).map((q) => (
                    <button
                      key={q}
                      onClick={() => {
                        setSettingsState({ ...settingsState, graphicsQuality: q });
                        engineRef.current?.updateSettings({ graphicsQuality: q });
                      }}
                      className={`px-3 py-1.5 rounded-lg font-semibold capitalize ${
                        settingsState.graphicsQuality === q
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {q === 'low' ? 'Ringan (HP)' : 'Tinggi'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-white/10">
                {!confirmReset ? (
                  <button
                    onClick={() => setConfirmReset(true)}
                    className="w-full py-2.5 rounded-xl bg-red-600/20 border border-red-500/40 text-red-300 hover:bg-red-600/30 font-semibold flex items-center justify-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Hapus & Reset Progres Permainan</span>
                  </button>
                ) : (
                  <div className="bg-red-950/50 border border-red-500/40 p-3 rounded-xl space-y-2">
                    <p className="text-red-200">Yakin ingin menghapus semua uang, ikan, dan misi?</p>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          engineRef.current?.resetAllProgress();
                          setConfirmReset(false);
                        }}
                        className="flex-1 py-1.5 rounded-lg bg-red-500 text-white font-bold"
                      >
                        Ya, Hapus Data
                      </button>
                      <button
                        onClick={() => setConfirmReset(false)}
                        className="flex-1 py-1.5 rounded-lg bg-slate-800 text-slate-300"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Start Screen / Pause Overlay */}
      {hud && (!hud.started || hud.paused) && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090d16]/80 p-4">
          <div className="max-w-lg w-full bg-[#0f172a] border border-white/15 rounded-2xl p-6 md:p-8 text-center space-y-5 shadow-2xl">
            <div className="space-y-2">
              <p className="text-xs font-semibold tracking-widest text-amber-400">
                OPEN WORLD 3D SANDBOX & DRIVE SIMULATOR
              </p>
              <h1 className="text-2xl md:text-4xl font-bold font-display text-white">
                Mini Life City: Open World Adventure
              </h1>
              <p className="text-xs md:text-sm text-slate-300 leading-relaxed">
                Jelajahi kota 3D dengan bebas, kendarai 5 jenis kendaraan, memancing ikan langka di Dermaga Danau Biru, patuhi lampu lalu lintas serta perlintasan kereta api, dan selesaikan 10 misi kota!
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 text-left bg-[#090d16] p-3.5 rounded-xl border border-white/10 text-xs">
              <div>
                <div className="font-bold text-amber-400">Eksplorasi & Mobil</div>
                <div className="text-slate-400 mt-0.5">WASD / Joystick & Tombol E untuk masuk mobil</div>
              </div>
              <div>
                <div className="font-bold text-sky-400">Danau & Pancing</div>
                <div className="text-slate-400 mt-0.5">Tangkap 5 jenis ikan & jual di Pasar Ikan</div>
              </div>
              <div>
                <div className="font-bold text-emerald-400">Simulasi Kota</div>
                <div className="text-slate-400 mt-0.5">Kereta api aktif, jembatan, bengkel & pom bensin</div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                onClick={() => engineRef.current?.startGame()}
                className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold font-display text-sm md:text-base transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Gamepad2 className="w-5 h-5" />
                <span>{hud.started ? 'LANJUTKAN BERMAIN' : 'MULAI PETUALANGAN SEKARANG'}</span>
              </button>
              <button
                onClick={() => engineRef.current?.toggleModal('controls')}
                className="w-full sm:w-auto px-5 py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs md:text-sm transition-colors cursor-pointer"
              >
                Lihat Kontrol
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

