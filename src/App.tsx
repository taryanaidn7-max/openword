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
  Volume2,
  VolumeX,
  Wrench,
  ChevronDown,
  ChevronUp,
  Camera,
  CheckCircle2,
  AlertTriangle,
  Package,
  Train,
  Briefcase,
  Target,
  Zap,
  User,
  X,
  Moon,
  Store,
  Sparkles,
  Building2,
  Eye,
  Bus,
  MapPin,
  Navigation,
  CloudRain,
  Snowflake,
} from 'lucide-react';
import { GameEngine } from './game/GameEngine';
import CharacterCustomizerModal from './components/CharacterCustomizerModal';
import {
  CABLE_CAR_LOOP_POINTS,
  CABLE_CAR_STATIONS,
  CAMPING_AREA_BOUNDS,
  CORE_BUS_DESTINATIONS,
  GRAND_LAKE_BOUNDS,
  RAIL_LOOP_POINTS,
  SAKURA_PARK_BOUNDS,
  TRAIN_STATIONS,
  getCityInfo,
  getEastRiverCenterZ,
  getInterCityRiverCenterX,
  getMacroCellCoords,
  getMacroCellData,
  isSnowMacroCell,
} from './game/ChunkManager';
import {
  FISH_CATALOG,
  FISH_SIZE_TIERS,
  GameHUDState,
  SHOP_CATALOG,
  TRANSIT_FARES,
  VEHICLE_SPECS,
  VehicleType,
  getFishSizePrice,
} from './game/types';
import { loadGameData } from './game/SaveManager';

function buildRiverPolylines(centerX: number, centerZ: number, halfSpan: number) {
  const minZ = Math.floor((centerZ - halfSpan - 40) / 24) * 24;
  const maxZ = Math.ceil((centerZ + halfSpan + 40) / 24) * 24;
  const northPts: string[] = [];
  const southPts: string[] = [];
  for (let z = minZ; z <= maxZ; z += 24) {
    if (z <= 136) {
      northPts.push(`${getInterCityRiverCenterX(z).toFixed(0)},${z}`);
    }
    if (z >= 336) {
      southPts.push(`${getInterCityRiverCenterX(z).toFixed(0)},${z}`);
    }
  }
  const minX = Math.max(134, Math.floor((centerX - halfSpan - 40) / 24) * 24);
  const maxX = Math.ceil((centerX + halfSpan + 40) / 24) * 24;
  const eastPts: string[] = [];
  if (maxX >= 134) {
    for (let x = minX; x <= maxX; x += 24) {
      eastPts.push(`${x},${getEastRiverCenterZ(x).toFixed(0)}`);
    }
  }
  return {
    northRiver: northPts.join(' '),
    southRiver: southPts.join(' '),
    eastRiver: eastPts.join(' '),
  };
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [hud, setHud] = useState<GameHUDState | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [settingsState, setSettingsState] = useState(() => loadGameData().settings);
  const [selectedBusDestId, setSelectedBusDestId] = useState<string>(CORE_BUS_DESTINATIONS[0].id);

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

  // Camera look drag handlers on the 3D viewport (disabled in Character Studio so OrbitControls owns input)
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (hud?.activeModal === 'character') return;
    if (camPointerId.current !== null) return;
    camPointerId.current = e.pointerId;
    lastCamPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (hud?.activeModal === 'character') return;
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
        className="w-full h-full touch-none cursor-grab active:cursor-grabbing"
      />

      {/* Top Navigation & Status Bar (Hidden in Character Studio so only Studio Karakter is shown) */}
      {hud && hud.activeModal !== 'character' && (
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
              onClick={() => engineRef.current?.toggleModal('character')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Karakter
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
            <div className="text-xs font-mono-num text-slate-300 whitespace-nowrap flex items-center gap-1.5">
              <span className="text-emerald-400 font-bold">${hud.money}</span>
              <span className="text-slate-600">·</span>
              <span>{formatClock(hud.timeOfDay)}</span>
              {(hud.weather !== 'clear' || hud.inSnowRegion) && (
                <>
                  <span className="text-slate-600">·</span>
                  {hud.weather === 'snow' ? (
                    <span className="inline-flex items-center gap-1 text-cyan-200 font-semibold">
                      <Snowflake className="w-3.5 h-3.5 text-cyan-300" />
                      <span>Salju</span>
                    </span>
                  ) : hud.weather === 'rain' ? (
                    <span className="inline-flex items-center gap-1 text-sky-300 font-semibold">
                      <CloudRain className="w-3.5 h-3.5 text-sky-400" />
                      <span>Hujan</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-slate-200">
                      <Snowflake className="w-3.5 h-3.5 text-cyan-200" />
                      <span className="hidden sm:inline">Salju</span>
                    </span>
                  )}
                </>
              )}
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

      {/* Minimal Active Delivery / Courier / Energy Boost Chips */}
      {hud && hud.started && !hud.paused && hud.activeModal !== 'character' && (hud.hasDeliveryPackage || (hud.courierJobActive && hud.activeCourierJob) || hud.speedBoostTimer > 0) && (
        <div className="fixed top-14 left-4 z-10 pointer-events-none flex flex-col gap-1.5">
          {hud.speedBoostTimer > 0 && (
            <div className="bg-[#090d16]/90 border border-pink-400/50 text-pink-200 text-xs px-3 py-1.5 rounded-lg flex items-center gap-2 shadow-lg">
              <Zap className="w-3.5 h-3.5 text-pink-400 shrink-0" />
              <span>
                Energi Jajanan · <strong className="font-mono-num text-white">{hud.speedBoostTimer}d</strong>
              </span>
            </div>
          )}
          {hud.courierJobActive && hud.activeCourierJob && (
            <div className="bg-[#090d16]/90 border border-emerald-400/50 text-white text-xs px-3 py-1.5 rounded-lg flex items-center gap-2 shadow-lg">
              <Briefcase className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                {hud.activeCourierJob.pickedUp
                  ? `Antar ke ${hud.activeCourierJob.dropoffLabel}`
                  : `Jemput di ${hud.activeCourierJob.pickupLabel}`}
                {' · '}
                <strong className="text-emerald-400">+${hud.activeCourierJob.reward}</strong>
              </span>
            </div>
          )}
          {hud.hasDeliveryPackage && (
            <div className="bg-amber-500/95 text-slate-950 font-semibold text-xs px-3 py-1.5 rounded-lg flex items-center gap-2 shadow-lg">
              <Package className="w-4 h-4 shrink-0" />
              <span>Antar Paket ke Bengkel Kota</span>
            </div>
          )}
        </div>
      )}

      {/* Real-Time Infinite Procedural Scrolling Radar Mini-Map (Top-Right Corner) */}
      {hud && hud.started && !hud.paused && hud.activeModal !== 'character' && (() => {
        const px = hud.playerPos.x;
        const pz = hud.playerPos.z;
        const headingDeg = 180 - (hud.playerPos.rot * 180) / Math.PI;
        const { mx: baseMx, mz: baseMz } = getMacroCellCoords(px, pz);

        // Priority GPS target: active Courier pickup/dropoff if active, else Mission if missionsActive
        const courierTarget =
          hud.courierJobActive && hud.activeCourierJob
            ? hud.activeCourierJob.pickedUp
              ? hud.activeCourierJob.dropoffPos
              : hud.activeCourierJob.pickupPos
            : null;
        const target = courierTarget || (hud.missionsActive ? hud.activeMission?.targetPos : undefined);
        const targetColor = courierTarget ? '#10b981' : '#fbbf24';

        let pinX = target ? target.x : 0;
        let pinZ = target ? target.z : 0;
        let isPinClamped = false;
        if (target) {
          const dx = target.x - px;
          const dz = target.z - pz;
          const dist = Math.hypot(dx, dz);
          if (dist > 106) {
            pinX = px + (dx / dist) * 106;
            pinZ = pz + (dz / dist) * 106;
            isPinClamped = true;
          }
        }

        const radarCells = [];
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            radarCells.push(getMacroCellData(baseMx + dx, baseMz + dz));
          }
        }
        const railPointsStr = RAIL_LOOP_POINTS.map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' ');
        const cableCarPointsStr = CABLE_CAR_LOOP_POINTS.map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' ');
        const miniRivers = buildRiverPolylines(px, pz, 145);

        return (
          <div className="fixed top-14 right-4 z-20 flex flex-col items-end gap-1.5">
            <div className="relative w-36 h-36 sm:w-44 sm:h-44 rounded-2xl bg-[#090d16]/95 border border-white/20 p-1.5 shadow-2xl overflow-hidden">
              <div className="absolute top-2 left-2 z-10 flex items-center gap-1 text-[10px] font-mono-num font-bold text-amber-400 bg-black/75 px-1.5 py-0.5 rounded">
                <Compass className="w-3 h-3 text-amber-400" />
                <span>
                  {Math.abs(hud.playerPos.rot) < 0.8
                    ? 'S'
                    : Math.abs(hud.playerPos.rot - Math.PI / 2) < 0.8
                    ? 'T'
                    : Math.abs(hud.playerPos.rot + Math.PI / 2) < 0.8
                    ? 'B'
                    : 'U'}
                </span>
              </div>

              {target && (
                <div className="absolute top-2 right-2 z-10 text-[10px] font-mono-num font-bold text-emerald-400 bg-black/75 px-1.5 py-0.5 rounded">
                  {Math.round(Math.hypot(px - target.x, pz - target.z))}m
                </div>
              )}

              <div className="relative w-full h-full bg-[#1b3a2a] rounded-xl overflow-hidden border border-white/10">
                <svg
                  viewBox={`${px - 125} ${pz - 125} 250 250`}
                  className="w-full h-full block"
                  preserveAspectRatio="xMidYMid slice"
                >
                  {/* Infinite Procedural Lakes, Snow Regions & Winding Curvy Roads */}
                  {radarCells.map((cell) => {
                    const isSnow = isSnowMacroCell(cell.mx, cell.mz);
                    return (
                      <g key={`${cell.mx},${cell.mz}`}>
                        {isSnow && (
                          <rect
                            x={cell.mx * 320 - 160}
                            y={cell.mz * 320 - 160}
                            width={320}
                            height={320}
                            fill="#cbd5e1"
                            opacity={0.78}
                          />
                        )}
                        {cell.biome === 'city' && (
                          <circle cx={cell.hubX} cy={cell.hubZ} r={54} fill={isSnow ? '#64748b' : '#263549'} opacity={0.65} />
                        )}
                        {cell.lake && (
                          <circle cx={cell.lake.x} cy={cell.lake.z} r={cell.lake.r} fill={isSnow ? '#7dd3fc' : '#0ea5e9'} opacity={0.85} />
                        )}
                        <g stroke="#475569" strokeWidth={12} strokeLinecap="round" fill="none">
                          {cell.roadSegs.map((s, idx) => (
                            <line key={idx} x1={s.ax} y1={s.az} x2={s.bx} y2={s.bz} />
                          ))}
                        </g>
                      </g>
                    );
                  })}

                  {/* Core City Landmarks, City-Sized Grand Lake (Danau Raya), Long Suspension Bridge & Street Grid */}
                  <rect
                    x={GRAND_LAKE_BOUNDS.minX - 6}
                    y={GRAND_LAKE_BOUNDS.minZ - 9}
                    width={GRAND_LAKE_BOUNDS.maxX - GRAND_LAKE_BOUNDS.minX + 12}
                    height={12}
                    fill="#eab308"
                    opacity={0.8}
                  />
                  <rect
                    x={GRAND_LAKE_BOUNDS.minX - 6}
                    y={GRAND_LAKE_BOUNDS.maxZ - 3}
                    width={GRAND_LAKE_BOUNDS.maxX - GRAND_LAKE_BOUNDS.minX + 12}
                    height={12}
                    fill="#eab308"
                    opacity={0.8}
                  />
                  <rect
                    x={GRAND_LAKE_BOUNDS.minX}
                    y={GRAND_LAKE_BOUNDS.minZ}
                    width={GRAND_LAKE_BOUNDS.maxX - GRAND_LAKE_BOUNDS.minX}
                    height={GRAND_LAKE_BOUNDS.maxZ - GRAND_LAKE_BOUNDS.minZ}
                    rx={12}
                    fill="#0284c7"
                    opacity={0.92}
                  />
                  {/* Dedicated Inter-City Navigable River (Sungai Lintas Kota) */}
                  <g fill="none" stroke="#0ea5e9" strokeWidth={20} strokeLinecap="round" strokeLinejoin="round" opacity={0.88}>
                    {miniRivers.northRiver && <polyline points={miniRivers.northRiver} />}
                    {miniRivers.southRiver && <polyline points={miniRivers.southRiver} />}
                    {miniRivers.eastRiver && <polyline points={miniRivers.eastRiver} />}
                  </g>
                  <circle cx={108} cy={20} r={36} fill="#0ea5e9" opacity={0.88} />

                  <g stroke="#64748b" strokeWidth={11} strokeLinecap="round" fill="none">
                    <line x1={-40} y1={-105} x2={-40} y2={105} />
                    <line x1={0} y1={-160} x2={0} y2={105} />
                    <line x1={40} y1={-105} x2={40} y2={105} />
                    <line x1={-105} y1={-40} x2={105} y2={-40} />
                    <line x1={-160} y1={0} x2={105} y2={0} />
                    <line x1={-105} y1={40} x2={105} y2={40} />
                    <line x1={-105} y1={-105} x2={-105} y2={105} />
                    <line x1={105} y1={-105} x2={160} y2={-105} />
                    <line x1={-105} y1={-105} x2={105} y2={-105} />
                    <line x1={-105} y1={105} x2={105} y2={105} />
                    <line x1={105} y1={-105} x2={105} y2={105} />
                  </g>

                  {/* Tunnel-Aligned Railway Overpass Flyover Bridge (X = 0, Z = -92.5 to -47.5) */}
                  <line x1={0} y1={-92.5} x2={0} y2={-47.5} stroke="#f59e0b" strokeWidth={13} strokeLinecap="round" />
                  <line x1={0} y1={-92.5} x2={0} y2={-47.5} stroke="#475569" strokeWidth={9} strokeLinecap="round" />

                  {/* High Boat-Clearance East River Bridge (Z = -105, X = 112 to 161) */}
                  <line x1={112} y1={-105} x2={161} y2={-105} stroke="#cbd5e1" strokeWidth={12} strokeLinecap="round" />
                  <line x1={112} y1={-105} x2={161} y2={-105} stroke="#475569" strokeWidth={8} strokeLinecap="round" />

                  {/* 260m Grand Lake Long Suspension Bridge */}
                  <line x1={0} y1={105} x2={0} y2={365} stroke="#e2e8f0" strokeWidth={11} strokeLinecap="round" />
                  <line x1={0} y1={105} x2={0} y2={365} stroke="#ef4444" strokeWidth={3} strokeDasharray="8 6" />

                  {/* Inter-City Suspended Monorail / KRL Gantung Loop & 5 Stations */}
                  <polygon points={cableCarPointsStr} fill="none" stroke="#22d3ee" strokeWidth={4.2} />
                  {CABLE_CAR_STATIONS.map((st) => (
                    <rect key={st.id} x={st.x - 6.5} y={st.z - 6.5} width={13} height={13} rx={3} fill="#0284c7" stroke="#f8fafc" strokeWidth={1.8} />
                  ))}
                  <circle cx={hud.cableCarPos.x} cy={hud.cableCarPos.z} r={6} fill="#facc15" stroke="#0284c7" strokeWidth={2.2} />

                  {/* Grand Closed-Loop Railway & 4 City Stations */}
                  <polygon points={railPointsStr} fill="none" stroke="#f59e0b" strokeWidth={4} strokeDasharray="7 5" />
                  {TRAIN_STATIONS.map((st) => (
                    <rect key={st.id} x={st.x - 8} y={st.z - 6} width={16} height={12} rx={2} fill="#1d4ed8" stroke="#fbbf24" strokeWidth={2} />
                  ))}
                  {/* Live Moving Train */}
                  <circle cx={hud.trainPos.x} cy={hud.trainPos.z} r={6.5} fill="#ef4444" stroke="#ffffff" strokeWidth={2} />

                  {/* Wooden Footbridge to Camping & Sakura Park */}
                  <line x1={110} y1={82} x2={162} y2={82} stroke="#d97706" strokeWidth={5} strokeLinecap="round" />

                  {/* Riverside Camping Area (5 Tents & Campfires) */}
                  <rect
                    x={CAMPING_AREA_BOUNDS.minX}
                    y={CAMPING_AREA_BOUNDS.minZ}
                    width={CAMPING_AREA_BOUNDS.maxX - CAMPING_AREA_BOUNDS.minX}
                    height={CAMPING_AREA_BOUNDS.maxZ - CAMPING_AREA_BOUNDS.minZ}
                    rx={6}
                    fill="#14532d"
                    stroke="#f59e0b"
                    strokeWidth={1.6}
                    opacity={0.9}
                  />
                  {[
                    [174, 65],
                    [206, 65],
                    [176, 98],
                    [210, 96],
                    [194, 80],
                  ].map(([cx, cz], idx) => (
                    <circle key={`cmp-${idx}`} cx={cx} cy={cz} r={3.2} fill="#fb923c" stroke="#fef3c7" strokeWidth={1} />
                  ))}

                  {/* Half-City Sakura Blossom Park (Taman Bunga Sakura) */}
                  <rect
                    x={SAKURA_PARK_BOUNDS.minX}
                    y={SAKURA_PARK_BOUNDS.minZ}
                    width={SAKURA_PARK_BOUNDS.maxX - SAKURA_PARK_BOUNDS.minX}
                    height={SAKURA_PARK_BOUNDS.maxZ - SAKURA_PARK_BOUNDS.minZ}
                    rx={10}
                    fill="#831843"
                    stroke="#f9a8d4"
                    strokeWidth={2}
                    opacity={0.78}
                  />
                  <rect
                    x={SAKURA_PARK_BOUNDS.minX + 10}
                    y={SAKURA_PARK_BOUNDS.minZ + 12}
                    width={SAKURA_PARK_BOUNDS.maxX - SAKURA_PARK_BOUNDS.minX - 20}
                    height={SAKURA_PARK_BOUNDS.maxZ - SAKURA_PARK_BOUNDS.minZ - 24}
                    rx={6}
                    fill="none"
                    stroke="#fbcfe8"
                    strokeWidth={3.5}
                    opacity={0.8}
                  />
                  <circle cx={217} cy={196} r={10} fill="#38bdf8" stroke="#fbcfe8" strokeWidth={1.5} />

                  {/* Core City Fish Markets (2 Shops) */}
                  <circle cx={58} cy={52} r={5} fill="#06b6d4" stroke="#ffffff" strokeWidth={1.5} />
                  <circle cx={-62} cy={90} r={5} fill="#06b6d4" stroke="#ffffff" strokeWidth={1.5} />

                  {/* Retail Shops (Ice Cream, Cafe, Bakso, Souvenir) */}
                  <circle cx={17} cy={86} r={5} fill="#ec4899" stroke="#ffffff" strokeWidth={1.5} />
                  <circle cx={-17} cy={86} r={5} fill="#f59e0b" stroke="#ffffff" strokeWidth={1.5} />
                  <circle cx={56} cy={-20} r={5} fill="#ef4444" stroke="#ffffff" strokeWidth={1.5} />
                  <circle cx={56} cy={18} r={5} fill="#14b8a6" stroke="#ffffff" strokeWidth={1.5} />

                  {/* Amusement Park (Taman Wahana Rekreasi) */}
                  <circle cx={73} cy={81} r={9} fill="#a855f7" stroke="#fde047" strokeWidth={2} opacity={0.95} />

                  {/* Bus Terminals & Halte Bus */}
                  {(hud.busDestinations.length ? hud.busDestinations : CORE_BUS_DESTINATIONS).map((stop) => (
                    <g key={stop.id} transform={`translate(${stop.x}, ${stop.z})`}>
                      {stop.isTerminal ? (
                        <rect x={-6.5} y={-6.5} width={13} height={13} rx={2.5} fill="#0ea5e9" stroke="#facc15" strokeWidth={1.8} />
                      ) : (
                        <circle r={4.6} fill="#22d3ee" stroke="#0f172a" strokeWidth={1.4} />
                      )}
                    </g>
                  ))}

                  {/* Active Objective Pin */}
                  {target && (
                    <g transform={`translate(${pinX}, ${pinZ})`}>
                      <circle r={isPinClamped ? 6 : 7.5} fill={targetColor} stroke="#ffffff" strokeWidth={2} />
                    </g>
                  )}

                  {/* Player Marker & Heading Arrow */}
                  <g transform={`translate(${px}, ${pz}) rotate(${headingDeg})`}>
                    <polygon points="0,-10 7,7 0,3.5 -7,7" fill="#38bdf8" stroke="#0f172a" strokeWidth={1.8} />
                  </g>
                </svg>
              </div>

              <div className="mt-1 flex items-center justify-between text-[10px] text-slate-300 font-mono-num px-1">
                <span className="truncate max-w-[115px] text-cyan-300 font-semibold" title={`${hud.currentCityName} (X:${Math.round(px)} Z:${Math.round(pz)})`}>
                  [{hud.currentCityCode}] {Math.round(px)},{Math.round(pz)}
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
        );
      })()}

      {/* Toast Notification Banner (Top-Center) */}
      {hud?.notification && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none bg-[#0f172a]/95 border border-amber-400/50 text-white px-4 py-2.5 rounded-xl shadow-lg text-xs md:text-sm font-medium flex items-center gap-2 whitespace-nowrap">
          <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{hud.notification}</span>
        </div>
      )}

      {/* Interactive Contextual Prompt Banner (Above Bottom Dock) */}
      {hud && hud.started && !hud.paused && hud.activeModal !== 'character' && (hud.nearbyPrompt || hud.fishingState !== 'idle') && (
        <div className="fixed bottom-32 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2">
          {hud.fishingState === 'waiting' && (
            <div className="bg-[#090d16]/90 border border-sky-400/40 text-sky-200 px-4 py-2 rounded-xl text-xs md:text-sm font-medium">
              {hud.inBoat
                ? 'Menunggu ikan menggigit umpan dari atas perahu... Tetap tenang.'
                : 'Menunggu ikan menggigit umpan... Tetap tenang di tepi air.'}
            </div>
          )}

          {hud.fishingState === 'biting' && (
            <button
              onClick={() => engineRef.current?.triggerFishingAction()}
              className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold font-display px-6 py-3 rounded-xl shadow-xl text-sm md:text-base flex items-center gap-2 cursor-pointer"
            >
              <Fish className="w-5 h-5" />
              <span>IKAN MENGGIGIT! TEKAN TARIK PANCING SEKARANG!</span>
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
      {hud && hud.started && !hud.paused && hud.activeModal !== 'character' && (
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

          {/* Right Touch Action Buttons (Walking, Driving, or Train Mode) */}
          <div className="fixed bottom-24 right-5 z-20 flex flex-col items-end gap-2">
            <div className="flex items-center gap-2">
              {hud.inTrain && (
                <>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      engineRef.current?.toggleTrainSpeedBoost();
                    }}
                    className={`px-3.5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md ${
                      hud.trainSpeedBoost ? 'bg-emerald-400 text-slate-950' : 'bg-slate-800 text-white border border-white/20'
                    }`}
                  >
                    <Zap className="w-4 h-4" />
                    <span>{hud.trainSpeedBoost ? 'Ekspres' : 'Percepat'}</span>
                  </button>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      engineRef.current?.triggerPrimaryInteract();
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-amber-400 active:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md"
                  >
                    <Train className="w-4 h-4" />
                    <span>Turun (E)</span>
                  </button>
                </>
              )}

              {hud.inCableCar && (
                <>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      engineRef.current?.toggleCableCarSpeedBoost();
                    }}
                    className={`px-3.5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md ${
                      hud.cableCarSpeedBoost ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-white border border-white/20'
                    }`}
                  >
                    <Zap className="w-4 h-4" />
                    <span>{hud.cableCarSpeedBoost ? 'Cepat' : 'Percepat'}</span>
                  </button>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      engineRef.current?.triggerPrimaryInteract();
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-amber-400 active:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md"
                  >
                    <Compass className="w-4 h-4" />
                    <span>Turun (E)</span>
                  </button>
                </>
              )}

              {(hud.inFerrisWheel || hud.activeParkRide) && (
                <button
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    engineRef.current?.triggerPrimaryInteract();
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-amber-400 active:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    Turun{' '}
                    {hud.activeParkRide === 'carousel'
                      ? 'Komidi Putar'
                      : hud.activeParkRide === 'swing'
                      ? 'Ayunan'
                      : hud.activeParkRide === 'pirate_ship'
                      ? 'Kora-Kora'
                      : 'Bianglala'}{' '}
                    (E)
                  </span>
                </button>
              )}

              {!hud.inTrain && !hud.inCableCar && !hud.inFerrisWheel && !hud.activeParkRide && hud.inBus && (
                <button
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    engineRef.current?.openBusTransportModal();
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-cyan-400 active:bg-cyan-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md"
                >
                  <Navigation className="w-4 h-4" />
                  <span>Tujuan Bus (Jumpto)</span>
                </button>
              )}

              {!hud.inTrain && !hud.inCableCar && !hud.inFerrisWheel && !hud.activeParkRide && (hud.canFish || hud.fishingState !== 'idle') && (!hud.inVehicle || hud.inBoat) && (
                <button
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    engineRef.current?.triggerFishingAction();
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-sky-500 active:bg-sky-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md"
                >
                  <Fish className="w-4 h-4" />
                  <span>{hud.fishingState === 'biting' ? 'TARIK!' : hud.fishingState === 'waiting' ? 'Batal' : 'Pancing (F)'}</span>
                </button>
              )}

              {!hud.inTrain && !hud.inCableCar && !hud.inFerrisWheel && !hud.activeParkRide && (hud.canEnterVehicle || hud.nearbyPrompt) && (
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

            {!hud.inTrain && !hud.inCableCar && !hud.inFerrisWheel && !hud.activeParkRide && !hud.inVehicle ? (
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
            ) : hud.inVehicle ? (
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
            ) : null}
          </div>
        </>
      )}

      {/* Unified Collapsible Bottom Control Dock (Three.js Spatial Ergonomic Standard) */}
      {hud && hud.started && hud.activeModal !== 'character' && (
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
            {/* Vehicle, Train, or Walking Status */}
            <div className="flex items-center gap-4">
              {hud.inTrain ? (
                <div className="flex items-center gap-4 text-xs">
                  <div>
                    <div className="text-[10px] text-amber-400 font-semibold flex items-center gap-1">
                      <Train className="w-3.5 h-3.5" />
                      <span>Kereta Wisata · {hud.trainStationName || 'Rute Kota'}</span>
                    </div>
                    <div className="text-lg font-bold font-mono-num text-white leading-none">
                      {hud.speedKmh} <span className="text-xs font-normal text-slate-300">KM/H</span>
                    </div>
                  </div>
                </div>
              ) : hud.inCableCar ? (
                <div className="flex items-center gap-4 text-xs">
                  <div>
                    <div className="text-[10px] text-cyan-400 font-semibold flex items-center gap-1">
                      <Train className="w-3.5 h-3.5" />
                      <span>KRL Gantung · {hud.cableCarStationName || 'Monorel Antar-Kota'}</span>
                    </div>
                    <div className="text-lg font-bold font-mono-num text-white leading-none">
                      {hud.speedKmh} <span className="text-xs font-normal text-slate-300">KM/H</span>
                    </div>
                  </div>
                </div>
              ) : hud.inFerrisWheel || hud.activeParkRide ? (
                <div className="flex items-center gap-3 text-xs">
                  <Sparkles className="w-4 h-4 text-purple-400" />
                  <div>
                    <div className="text-[10px] text-purple-300 font-semibold">Taman Wahana Rekreasi</div>
                    <div className="text-sm font-bold text-white leading-none">
                      Naik{' '}
                      {hud.activeParkRide === 'carousel'
                        ? 'Komidi Putar'
                        : hud.activeParkRide === 'swing'
                        ? 'Ayunan Taman'
                        : hud.activeParkRide === 'pirate_ship'
                        ? 'Kapal Kora-Kora'
                        : 'Bianglala Raksasa'}
                    </div>
                  </div>
                </div>
              ) : hud.inVehicle ? (
                <div className="flex items-center gap-4 text-xs">
                  <div>
                    <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                      <span>{hud.activeVehicleName}</span>
                      {hud.isPillion && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-bold text-[9px]">
                          BONCENG (KONTROL PENUH)
                        </span>
                      )}
                    </div>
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
                  <span>
                    Jalan Kaki · <strong className="text-cyan-300">[{hud.currentCityCode}]</strong> {hud.currentCityName}
                  </span>
                </div>
              )}
            </div>

            {/* Quick Action Dock Buttons */}
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {hud.inBus && (
                <button
                  onClick={() => engineRef.current?.openBusTransportModal()}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Bus className="w-3.5 h-3.5" />
                  <span>Tujuan Bus</span>
                </button>
              )}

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
                onClick={() => engineRef.current?.toggleModal('character')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <User className="w-3.5 h-3.5 text-pink-400" />
                <span>Karakter</span>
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

      {/* Modal: Infinite Live World Map, Mode Toggles (Kurir & Misi), & Mission List */}
      {hud && hud.activeModal === 'map' && (() => {
        const px = hud.playerPos.x;
        const pz = hud.playerPos.z;
        const { mx: baseMx, mz: baseMz } = getMacroCellCoords(px, pz);
        const cells = [];
        for (let dz = -2; dz <= 2; dz++) {
          for (let dx = -2; dx <= 2; dx++) {
            cells.push(getMacroCellData(baseMx + dx, baseMz + dz));
          }
        }
        const railPointsStr = RAIL_LOOP_POINTS.map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' ');
        const cableCarPointsStr = CABLE_CAR_LOOP_POINTS.map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' ');
        const worldRivers = buildRiverPolylines(px, pz, 560);
        const courierTarget =
          hud.courierJobActive && hud.activeCourierJob
            ? hud.activeCourierJob.pickedUp
              ? hud.activeCourierJob.dropoffPos
              : hud.activeCourierJob.pickupPos
            : null;
        const missionTarget = hud.missionsActive ? hud.activeMission?.targetPos : undefined;

        return (
          <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
            <div className="bg-[#0f172a] border border-white/15 rounded-2xl max-w-3xl w-full p-5 max-h-[88vh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="text-lg font-bold font-display text-white">
                  Peta Dunia Tak Terbatas, Pekerjaan & Misi
                </h2>
                <button
                  onClick={() => engineRef.current?.toggleModal('none')}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Infinite Live World SVG Map (1040m x 1040m centered on player) */}
                <div className="bg-[#090d16] border border-white/10 rounded-xl p-3 flex flex-col items-center">
                  <div className="w-full max-w-[360px] aspect-square bg-[#1b3a2a] rounded-lg overflow-hidden border border-white/10">
                    <svg viewBox={`${px - 520} ${pz - 520} 1040 1040`} className="w-full h-full block">
                      {cells.map((cell) => {
                        const isSnow = isSnowMacroCell(cell.mx, cell.mz);
                        return (
                          <g key={`${cell.mx},${cell.mz}`}>
                            {isSnow && (
                              <rect
                                x={cell.mx * 320 - 160}
                                y={cell.mz * 320 - 160}
                                width={320}
                                height={320}
                                fill="#cbd5e1"
                                opacity={0.8}
                              />
                            )}
                            {cell.biome === 'city' && (
                              <circle cx={cell.hubX} cy={cell.hubZ} r={82} fill={isSnow ? '#64748b' : '#263549'} opacity={0.7} />
                            )}
                            {cell.lake && (
                              <circle cx={cell.lake.x} cy={cell.lake.z} r={cell.lake.r} fill={isSnow ? '#7dd3fc' : '#0ea5e9'} opacity={0.85} />
                            )}
                            <g stroke="#475569" strokeWidth={18} strokeLinecap="round" fill="none">
                              {cell.roadSegs.map((s, idx) => (
                                <line key={idx} x1={s.ax} y1={s.az} x2={s.bx} y2={s.bz} />
                              ))}
                            </g>
                            {cell.biome !== 'core' && (() => {
                              const cInfo = getCityInfo(cell.mx, cell.mz);
                              return (
                                <text
                                  x={cell.hubX}
                                  y={cell.hubZ - 24}
                                  textAnchor="middle"
                                  fill={isSnow ? '#0f172a' : '#cbd5e1'}
                                  fontSize={23}
                                  fontWeight="bold"
                                  opacity={0.9}
                                >
                                  [{cInfo.code}] {cInfo.name.replace(/Kota |Desa |Danau |Bukit /g, '')}
                                </text>
                              );
                            })()}
                          </g>
                        );
                      })}

                      {/* Core City Base, City-Sized Grand Lake (Danau Raya) & Long Suspension Bridge */}
                      <rect
                        x={GRAND_LAKE_BOUNDS.minX - 10}
                        y={GRAND_LAKE_BOUNDS.minZ - 12}
                        width={GRAND_LAKE_BOUNDS.maxX - GRAND_LAKE_BOUNDS.minX + 20}
                        height={15}
                        fill="#eab308"
                        opacity={0.8}
                      />
                      <rect
                        x={GRAND_LAKE_BOUNDS.minX - 10}
                        y={GRAND_LAKE_BOUNDS.maxZ - 3}
                        width={GRAND_LAKE_BOUNDS.maxX - GRAND_LAKE_BOUNDS.minX + 20}
                        height={15}
                        fill="#eab308"
                        opacity={0.8}
                      />
                      <rect
                        x={GRAND_LAKE_BOUNDS.minX}
                        y={GRAND_LAKE_BOUNDS.minZ}
                        width={GRAND_LAKE_BOUNDS.maxX - GRAND_LAKE_BOUNDS.minX}
                        height={GRAND_LAKE_BOUNDS.maxZ - GRAND_LAKE_BOUNDS.minZ}
                        rx={18}
                        fill="#0284c7"
                        opacity={0.92}
                      />
                      {/* Dedicated Inter-City Navigable River (Sungai Lintas Kota) */}
                      <g fill="none" stroke="#0ea5e9" strokeWidth={24} strokeLinecap="round" strokeLinejoin="round" opacity={0.88}>
                        {worldRivers.northRiver && <polyline points={worldRivers.northRiver} />}
                        {worldRivers.southRiver && <polyline points={worldRivers.southRiver} />}
                        {worldRivers.eastRiver && <polyline points={worldRivers.eastRiver} />}
                      </g>
                      <circle cx={108} cy={20} r={36} fill="#0ea5e9" opacity={0.88} />
                      <g stroke="#94a3b8" strokeWidth={13} strokeLinecap="round" fill="none">
                        <line x1={-40} y1={-105} x2={-40} y2={105} />
                        <line x1={0} y1={-160} x2={0} y2={105} />
                        <line x1={40} y1={-105} x2={40} y2={105} />
                        <line x1={-105} y1={-40} x2={105} y2={-40} />
                        <line x1={-160} y1={0} x2={105} y2={0} />
                        <line x1={-105} y1={40} x2={105} y2={40} />
                        <line x1={-105} y1={-105} x2={160} y2={-105} />
                        <line x1={-105} y1={105} x2={105} y2={105} />
                        <line x1={-105} y1={-105} x2={-105} y2={105} />
                        <line x1={105} y1={-105} x2={105} y2={105} />
                      </g>
                      {/* Tunnel-Aligned Railway Overpass Bridge (X = 0) */}
                      <line x1={0} y1={-92.5} x2={0} y2={-47.5} stroke="#f59e0b" strokeWidth={17} strokeLinecap="round" />
                      <line x1={0} y1={-92.5} x2={0} y2={-47.5} stroke="#64748b" strokeWidth={11} strokeLinecap="round" />
                      {/* High Boat-Clearance East River Bridge */}
                      <line x1={112} y1={-105} x2={161} y2={-105} stroke="#e2e8f0" strokeWidth={16} strokeLinecap="round" />
                      <line x1={112} y1={-105} x2={161} y2={-105} stroke="#64748b" strokeWidth={10} strokeLinecap="round" />
                      {/* 260m Long Suspension Bridge */}
                      <line x1={0} y1={105} x2={0} y2={365} stroke="#f8fafc" strokeWidth={15} strokeLinecap="round" />
                      <line x1={0} y1={105} x2={0} y2={365} stroke="#ef4444" strokeWidth={4} strokeDasharray="14 10" />
                      <text x={0} y={8} textAnchor="middle" fill="#f8fafc" fontSize={28} fontWeight="bold">[K0] KOTA UTAMA</text>
                      <text x={0} y={240} textAnchor="middle" fill="#e0f2fe" fontSize={24} fontWeight="bold">DANAU RAYA [K0]</text>

                      {/* Inter-City Suspended Monorail / KRL Gantung Aerial Loop & 5 City Stations */}
                      <polygon points={cableCarPointsStr} fill="none" stroke="#22d3ee" strokeWidth={8} />
                      {CABLE_CAR_STATIONS.map((st) => (
                        <g key={st.id}>
                          <rect x={st.x - 13} y={st.z - 13} width={26} height={26} rx={5} fill="#0284c7" stroke="#f8fafc" strokeWidth={4} />
                          <text x={st.x} y={st.z + 32} textAnchor="middle" fill="#67e8f9" fontSize={20} fontWeight="bold">
                            {st.name.replace('Stasiun KRL Gantung ', 'KRL ')}
                          </text>
                        </g>
                      ))}
                      <circle cx={hud.cableCarPos.x} cy={hud.cableCarPos.z} r={15} fill="#facc15" stroke="#0284c7" strokeWidth={4.5} />

                      {/* Grand Railway Loop & 4 Stations */}
                      <polygon points={railPointsStr} fill="none" stroke="#f59e0b" strokeWidth={8} strokeDasharray="16 10" />
                      {TRAIN_STATIONS.map((st) => (
                        <g key={st.id}>
                          <rect x={st.x - 16} y={st.z - 12} width={32} height={24} rx={4} fill="#1d4ed8" stroke="#fbbf24" strokeWidth={4} />
                          <text x={st.x} y={st.z - 18} textAnchor="middle" fill="#93c5fd" fontSize={22} fontWeight="bold">
                            {st.name}
                          </text>
                        </g>
                      ))}
                      <circle cx={hud.trainPos.x} cy={hud.trainPos.z} r={16} fill="#ef4444" stroke="#ffffff" strokeWidth={4} />

                      {/* Wooden Footbridge + Camping Area + Half-City Sakura Blossom Park */}
                      <line x1={110} y1={82} x2={162} y2={82} stroke="#d97706" strokeWidth={8} strokeLinecap="round" />
                      <g>
                        <rect
                          x={CAMPING_AREA_BOUNDS.minX}
                          y={CAMPING_AREA_BOUNDS.minZ}
                          width={CAMPING_AREA_BOUNDS.maxX - CAMPING_AREA_BOUNDS.minX}
                          height={CAMPING_AREA_BOUNDS.maxZ - CAMPING_AREA_BOUNDS.minZ}
                          rx={8}
                          fill="#14532d"
                          stroke="#f59e0b"
                          strokeWidth={3}
                          opacity={0.92}
                        />
                        {[
                          [174, 65],
                          [206, 65],
                          [176, 98],
                          [210, 96],
                          [194, 80],
                        ].map(([cx, cz], idx) => (
                          <circle key={`wcmp-${idx}`} cx={cx} cy={cz} r={4.8} fill="#fb923c" stroke="#fef3c7" strokeWidth={1.8} />
                        ))}
                        <text x={193} y={50} textAnchor="middle" fill="#fde68a" fontSize={17} fontWeight="bold">
                          KEMAH [K0]
                        </text>
                      </g>

                      <g>
                        <rect
                          x={SAKURA_PARK_BOUNDS.minX}
                          y={SAKURA_PARK_BOUNDS.minZ}
                          width={SAKURA_PARK_BOUNDS.maxX - SAKURA_PARK_BOUNDS.minX}
                          height={SAKURA_PARK_BOUNDS.maxZ - SAKURA_PARK_BOUNDS.minZ}
                          rx={14}
                          fill="#831843"
                          stroke="#f9a8d4"
                          strokeWidth={3.5}
                          opacity={0.78}
                        />
                        <rect
                          x={SAKURA_PARK_BOUNDS.minX + 10}
                          y={SAKURA_PARK_BOUNDS.minZ + 12}
                          width={SAKURA_PARK_BOUNDS.maxX - SAKURA_PARK_BOUNDS.minX - 20}
                          height={SAKURA_PARK_BOUNDS.maxZ - SAKURA_PARK_BOUNDS.minZ - 24}
                          rx={10}
                          fill="none"
                          stroke="#fbcfe8"
                          strokeWidth={5}
                          opacity={0.85}
                        />
                        <circle cx={217} cy={196} r={13} fill="#38bdf8" stroke="#fbcfe8" strokeWidth={2.5} />
                        <text x={217} y={248} textAnchor="middle" fill="#fbcfe8" fontSize={19} fontWeight="bold">
                          TAMAN SAKURA
                        </text>
                      </g>

                      {/* Core City Fish Markets (2 Shops) */}
                      <circle cx={58} cy={52} r={11} fill="#06b6d4" stroke="#ffffff" strokeWidth={3} />
                      <circle cx={-62} cy={90} r={11} fill="#06b6d4" stroke="#ffffff" strokeWidth={3} />

                      {/* Retail Shops & Amusement Park */}
                      <circle cx={17} cy={86} r={11} fill="#ec4899" stroke="#ffffff" strokeWidth={3} />
                      <circle cx={-17} cy={86} r={11} fill="#f59e0b" stroke="#ffffff" strokeWidth={3} />
                      <circle cx={56} cy={-20} r={11} fill="#ef4444" stroke="#ffffff" strokeWidth={3} />
                      <circle cx={56} cy={18} r={11} fill="#14b8a6" stroke="#ffffff" strokeWidth={3} />
                      <g>
                        <circle cx={73} cy={81} r={20} fill="#a855f7" stroke="#fde047" strokeWidth={4} />
                        <text x={73} y={114} textAnchor="middle" fill="#e9d5ff" fontSize={19} fontWeight="bold">
                          WAHANA
                        </text>
                      </g>

                      {/* Bus Terminals & Halte Bus Markers */}
                      {(hud.busDestinations.length ? hud.busDestinations : CORE_BUS_DESTINATIONS).map((stop) => (
                        <g key={stop.id} transform={`translate(${stop.x}, ${stop.z})`}>
                          {stop.isTerminal ? (
                            <>
                              <rect x={-14} y={-14} width={28} height={28} rx={5} fill="#0ea5e9" stroke="#facc15" strokeWidth={4} />
                              <text y={-20} textAnchor="middle" fill="#7dd3fc" fontSize={17} fontWeight="bold">
                                [{stop.cityCode}] BUS
                              </text>
                            </>
                          ) : (
                            <circle r={10} fill="#22d3ee" stroke="#0f172a" strokeWidth={3} />
                          )}
                        </g>
                      ))}

                      {/* Courier Job Pin */}
                      {courierTarget && (
                        <circle cx={courierTarget.x} cy={courierTarget.z} r={24} fill="#10b981" stroke="#ffffff" strokeWidth={5} />
                      )}

                      {/* Active Mission Target */}
                      {missionTarget && (
                        <circle cx={missionTarget.x} cy={missionTarget.z} r={22} fill="#fbbf24" stroke="#ffffff" strokeWidth={5} />
                      )}

                      {/* Player Marker */}
                      <circle cx={px} cy={pz} r={24} fill="#38bdf8" stroke="#090d16" strokeWidth={6} />
                    </svg>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-2 text-center">
                    Posisi: <strong className="text-cyan-300">[{hud.currentCityCode}] {hud.currentCityName}</strong> ({px}, {pz}) · Area Putih = Wilayah Salju · Kotak Cyan = Terminal Bus
                  </p>
                </div>

                {/* Right Column: Menu Toggles (Kurir / Driver & Misi) + Missions */}
                <div className="flex flex-col gap-3">
                  {/* Toggle Kurir / Driver & Toggle Misi */}
                  <div className="bg-[#090d16] border border-white/10 rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <Briefcase className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div>
                          <div className="font-bold text-white">Job Kurir / Driver</div>
                          <div className="text-[11px] text-slate-400">Aktifkan untuk ambil order antar barang</div>
                        </div>
                      </div>
                      <button
                        onClick={() => engineRef.current?.toggleCourierJob()}
                        className={`px-3 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition-colors ${
                          hud.courierJobActive
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {hud.courierJobActive ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </div>

                    {hud.courierJobActive && hud.activeCourierJob && (
                      <div className="bg-emerald-950/35 border border-emerald-500/30 rounded-lg px-2.5 py-2 text-[11px] text-emerald-200">
                        {hud.activeCourierJob.pickedUp ? 'Menuju Tujuan: ' : 'Jemput Muatan: '}
                        <strong>
                          {hud.activeCourierJob.pickedUp
                            ? hud.activeCourierJob.dropoffLabel
                            : hud.activeCourierJob.pickupLabel}
                        </strong>{' '}
                        (+${hud.activeCourierJob.reward})
                      </div>
                    )}

                    <div className="border-t border-white/10 pt-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <Target className="w-4 h-4 text-amber-400 shrink-0" />
                        <div>
                          <div className="font-bold text-white">Mode Misi Petualangan</div>
                          <div className="text-[11px] text-slate-400">Matikan untuk eksplorasi bebas</div>
                        </div>
                      </div>
                      <button
                        onClick={() => engineRef.current?.toggleMissions()}
                        className={`px-3 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition-colors ${
                          hud.missionsActive
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {hud.missionsActive ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </div>
                  </div>

                  {/* Missions List */}
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {hud.missions.map((m) => (
                      <div
                        key={m.id}
                        className={`p-3 rounded-xl border text-xs ${
                          !hud.missionsActive
                            ? 'bg-[#090d16]/50 border-white/5 text-slate-500'
                            : m.completed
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
          </div>
        );
      })()}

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
                Belum ada ikan yang ditangkap. Pergilah ke tepi sungai, Danau Biru, Danau Raya, atau naik Perahu Mancing lalu tekan tombol Pancing (F)!
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {hud.inventory.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between bg-[#090d16] border border-white/10 px-3.5 py-2.5 rounded-xl text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white flex items-center gap-2">
                        <span>{item.name}</span>
                        <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 text-[10px] font-bold">
                          {item.size || 'Sedang'}
                        </span>
                      </div>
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
              <span>Jual ikan di Toko Ikan (maks 2 per kota · lihat harga lengkap di toko)</span>
              <span className="font-mono-num text-white font-semibold">
                Total Nilai: ${hud.inventory.reduce((s, f) => s + f.price, 0)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Fish Market Shop & 5-Tier Size Price Chart */}
      {hud && hud.activeModal === 'fish_market' && (() => {
        const totalSellValue = hud.inventory.reduce((sum, f) => sum + f.price, 0);
        return (
          <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
            <div className="bg-[#0f172a] border border-cyan-400/35 rounded-2xl max-w-2xl w-full p-5 max-h-[88vh] overflow-y-auto space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0">
                    <Fish className="w-5 h-5 text-cyan-400" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold font-display text-white">
                      Toko Jual Beli Ikan · [{hud.currentCityCode}]
                    </h2>
                    <p className="text-xs text-slate-400">
                      Jual hasil pancingmu untuk naik wahana, kereta, KRL gantung & bus kota
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => engineRef.current?.toggleModal('none')}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Wallet & Sell All Action */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#090d16] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-slate-300">Saldo Dompet:</span>
                  <span className="font-mono-num font-bold text-emerald-400 text-sm">${hud.money}</span>
                </div>
                <button
                  onClick={() => engineRef.current?.sellAllFish()}
                  disabled={hud.inventory.length === 0}
                  className={`px-3.5 py-1.5 rounded-lg font-bold transition-colors ${
                    hud.inventory.length > 0
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  Jual Semua Ikan ({hud.inventory.length}) · +${totalSellValue}
                </button>
              </div>

              {/* Caught Fish Inventory */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                  Ikan di Tas Kamu ({hud.inventory.length})
                </h3>
                {hud.inventory.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-[#090d16] border border-white/10 rounded-xl p-4 text-center">
                    Tas ikan masih kosong. Memancinglah di sungai, danau, atau dari atas Perahu Mancing (tekan F)!
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {hud.inventory.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 bg-[#090d16] border border-white/10 px-3 py-2 rounded-xl text-xs"
                      >
                        <div>
                          <div className="font-semibold text-white flex items-center gap-2">
                            <span>{item.name}</span>
                            <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 text-[10px] font-bold">
                              {item.size || 'Sedang'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {item.rarity} · {item.weight} kg
                          </div>
                        </div>
                        <button
                          onClick={() => engineRef.current?.sellFishById(item.id)}
                          className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs cursor-pointer shrink-0 font-mono-num"
                        >
                          Jual +${item.price}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Full 5x5 Size-Tier Price List */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-cyan-300 uppercase tracking-wider">
                  Daftar Harga Jual Ikan (Kecil → Sangat Besar)
                </h3>
                <div className="overflow-x-auto bg-[#090d16] border border-white/10 rounded-xl">
                  <table className="w-full text-[11px] text-left">
                    <thead>
                      <tr className="border-b border-white/10 text-slate-400">
                        <th className="py-2 px-2.5 font-semibold">Jenis Ikan</th>
                        {FISH_SIZE_TIERS.map((tier) => (
                          <th key={tier.size} className="py-2 px-2 text-right font-semibold whitespace-nowrap">
                            {tier.size}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {FISH_CATALOG.map((fish) => (
                        <tr key={fish.name} className="border-b border-white/5 last:border-none">
                          <td className="py-2 px-2.5 text-white font-medium whitespace-nowrap">
                            {fish.name}
                            <div className="text-[10px] text-slate-500">{fish.rarity}</div>
                          </td>
                          {FISH_SIZE_TIERS.map((tier) => (
                            <td key={tier.size} className="py-2 px-2 text-right font-mono-num font-bold text-emerald-400">
                              ${getFishSizePrice(fish.price, tier.size)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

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

      {/* Modal: Interactive Retail Shop (Ice Cream, Cafe, Bakso, Souvenir) */}
      {hud && hud.activeModal === 'retail_shop' && hud.activeRetailShopId && (() => {
        const shop = SHOP_CATALOG[hud.activeRetailShopId];
        if (!shop) return null;
        return (
          <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
            <div className="bg-[#0f172a] border border-white/15 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-3">
                  <div
                    style={{ backgroundColor: shop.accentColor }}
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-xl shadow-md shrink-0"
                  >
                    {shop.items[0]?.emoji ?? '🏪'}
                  </div>
                  <div>
                    <h2 className="text-lg font-bold font-display text-white">{shop.name}</h2>
                    <p className="text-xs text-slate-400">{shop.subtitle}</p>
                  </div>
                </div>
                <button
                  onClick={() => engineRef.current?.toggleModal('none')}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between bg-[#090d16] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs">
                <span className="text-slate-300 flex items-center gap-1.5">
                  <Store className="w-4 h-4 text-amber-400" />
                  <span>Saldo Dompet Kamu</span>
                </span>
                <span className="font-mono-num font-bold text-emerald-400 text-sm">${hud.money}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[52vh] overflow-y-auto pr-0.5">
                {shop.items.map((item) => {
                  const canAfford = hud.money >= item.price;
                  return (
                    <div
                      key={item.id}
                      className="bg-[#090d16] border border-white/10 rounded-xl p-3.5 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xl">{item.emoji}</span>
                          <div className="font-bold text-sm text-white leading-tight">{item.name}</div>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">{item.description}</p>
                      </div>
                      <button
                        onClick={() => engineRef.current?.buyRetailItem(shop.id, item.id)}
                        disabled={!canAfford}
                        className={`w-full py-2 rounded-lg text-xs font-bold transition-colors ${
                          canAfford
                            ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {canAfford ? `Beli Sekarang ($${item.price})` : `Uang Kurang ($${item.price})`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal: Skyscraper Elevator Floor Picker (Lantai 1 -> Atap Panorama 360°) */}
      {hud && hud.activeModal === 'elevator' && hud.activeElevator && (() => {
        const elev = hud.activeElevator;
        const floorsTopDown = elev.floors.map((fl, idx) => ({ fl, idx })).reverse();
        return (
          <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
            <div className="bg-[#0f172a] border border-white/15 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center shrink-0">
                    <Building2 className="w-5 h-5 text-sky-400" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold font-display text-white">Lift · {elev.buildingName}</h2>
                    <p className="text-xs text-slate-400">Pilih lantai tujuan atau naik ke Atap Gedung Panorama</p>
                  </div>
                </div>
                <button
                  onClick={() => engineRef.current?.toggleModal('none')}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-0.5">
                {floorsTopDown.map(({ fl, idx }) => {
                  const isCurrent = idx === hud.activeElevatorFloorIdx;
                  return (
                    <button
                      key={idx}
                      onClick={() => engineRef.current?.selectElevatorFloor(idx)}
                      className={`w-full px-4 py-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        fl.isRooftop
                          ? isCurrent
                            ? 'bg-amber-400/25 border-amber-400 text-amber-200'
                            : 'bg-sky-950/60 hover:bg-sky-900/70 border-sky-400/50 text-white'
                          : isCurrent
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                          : 'bg-[#090d16] hover:bg-slate-800 border-white/10 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`w-8 h-8 rounded-lg font-mono-num font-bold text-xs flex items-center justify-center shrink-0 ${
                            fl.isRooftop
                              ? 'bg-amber-400 text-slate-950'
                              : isCurrent
                              ? 'bg-emerald-400 text-slate-950'
                              : 'bg-slate-800 text-slate-200'
                          }`}
                        >
                          {fl.isRooftop ? <Eye className="w-4 h-4" /> : `L${idx + 1}`}
                        </span>
                        <div>
                          <div className="font-bold text-sm leading-tight">{fl.label}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {fl.isRooftop
                              ? 'Dek Observasi Terbuka · Pemandangan Kota 360°'
                              : idx === 0
                              ? 'Akses Lobi & Jalan Utama'
                              : 'Ruang Kamar & Tempat Tidur'}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold shrink-0">
                        {isCurrent ? 'Di Sini' : 'Naik →'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal: Bus Transport Mode (Terminal & Halte Bus Jumpto) */}
      {hud && hud.activeModal === 'bus_transport' && (() => {
        const destinations = hud.busDestinations.length ? hud.busDestinations : CORE_BUS_DESTINATIONS;
        const selectedDest = destinations.find((d) => d.id === selectedBusDestId) || destinations[0];
        const distMeters = selectedDest
          ? Math.round(Math.hypot(selectedDest.x - hud.playerPos.x, selectedDest.z - hud.playerPos.z))
          : 0;
        const categoryLabels: Record<string, string> = {
          terminal: 'Terminal Bus / Pusat Kota',
          danau: 'Rekreasi Danau & Dermaga',
          wahana: 'Taman Wahana Bermain',
          kedai: 'Kedai, Kafe & Kuliner',
          belanja: 'Mall, Hotel & Toko',
          stasiun: 'Stasiun Kereta / KRL',
          layanan: 'Bengkel & Layanan Kota',
          kemah: 'Area Perkemahan Sungai',
          taman: 'Taman Bunga Sakura',
        };
        const canAffordBus = hud.money >= TRANSIT_FARES.bus;
        return (
          <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
            <div className="bg-[#0f172a] border border-cyan-400/30 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0">
                    <Bus className="w-5 h-5 text-cyan-400" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold font-display text-white">Mode Transport Bus</h2>
                    <p className="text-xs text-slate-400">
                      Posisi: <strong className="text-cyan-300">[{hud.currentCityCode}]</strong> {hud.currentCityName}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => engineRef.current?.toggleModal('none')}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-300">
                  Pilih Kota / Tempat Tujuan (Kode Kota & Lokasi):
                </label>
                <select
                  value={selectedDest?.id ?? ''}
                  onChange={(e) => setSelectedBusDestId(e.target.value)}
                  className="w-full bg-[#090d16] border border-cyan-400/40 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white focus:outline-none focus:border-cyan-400 cursor-pointer"
                >
                  {destinations.map((dest) => (
                    <option key={dest.id} value={dest.id}>
                      [{dest.cityCode}] {dest.name}
                    </option>
                  ))}
                </select>
              </div>

              {selectedDest && (
                <div className="bg-[#090d16] border border-white/10 rounded-xl p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-white text-sm">
                      <MapPin className="w-4 h-4 text-cyan-400 shrink-0" />
                      <span>
                        <span className="text-cyan-300 font-mono-num">[{selectedDest.cityCode}]</span> {selectedDest.name}
                      </span>
                    </div>
                    <span className="font-mono-num text-amber-400 font-semibold shrink-0">{distMeters}m</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-400">
                    <span>{categoryLabels[selectedDest.category] || 'Halte Bus'}</span>
                    <span className="text-slate-500 font-mono-num">
                      {selectedDest.cityName}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  onClick={() => selectedDest && engineRef.current?.teleportBusToDestination(selectedDest.id)}
                  className={`flex-1 py-2.5 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                    canAffordBus
                      ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
                      : 'bg-slate-800 text-slate-400 border border-red-500/40'
                  }`}
                >
                  <Navigation className="w-4 h-4" />
                  <span>
                    {canAffordBus
                      ? `Berangkat Otomatis ($${TRANSIT_FARES.bus})`
                      : `Saldo Kurang (Tarif $${TRANSIT_FARES.bus})`}
                  </span>
                </button>
                <button
                  onClick={() => engineRef.current?.toggleModal('none')}
                  className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Full-Body 3D Character Studio */}
      {hud && hud.activeModal === 'character' && (
        <CharacterCustomizerModal
          character={hud.character}
          onUpdate={(partial) => engineRef.current?.updateCharacterAppearance(partial)}
          onRandomize={() => engineRef.current?.randomizeCharacterAppearance()}
          onSetFacing={(facing) => engineRef.current?.setCharacterPreviewFacing(facing)}
          onSetControlMode={(mode) => engineRef.current?.setStudioControlMode(mode)}
          onZoom={(factor) => engineRef.current?.zoomStudio(factor)}
          onClose={() => engineRef.current?.toggleModal('none')}
        />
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
              <p><strong className="text-white">W, A, S, D / Panah:</strong> Berjalan (termasuk naik tangga dalam rumah), Mengemudi, atau Percepat Kereta Wisata</p>
              <p><strong className="text-white">Spasi (Space):</strong> Melompat (Saat jalan kaki) / Rem Tangan (Saat mengemudi)</p>
              <p><strong className="text-white">Shift:</strong> Berlari Cepat (Sprint)</p>
              <p><strong className="text-white">E (Interaksi):</strong> Masuk/Keluar Kendaraan, Duduk di Bangku Taman Sakura, Buka Toko Ikan, Naik Wahana Bermain (${TRANSIT_FARES.park_ride}), Kereta (${TRANSIT_FARES.train}), KRL Gantung (${TRANSIT_FARES.cable_car}), atau Bus (${TRANSIT_FARES.bus}). Mobil, motor, sepeda & perahu gratis dan otomatis kembali ke posisi awal bila ditinggal 30 detik!</p>
              <p><strong className="text-white">F (Mancing) & Toko Ikan:</strong> Memancing ikan acak (Kecil hingga Sangat Besar) lalu jual di maksimal 2 Toko Ikan di setiap kota.</p>
              <p><strong className="text-white">Kemah Sungai & Taman Bunga Sakura:</strong> Seberangi jembatan kayu Timur (Z: 82) menuju 5 Tenda Kemah & Api Unggun di tepi sungai, atau bersepeda santai di jalur Taman Bunga Sakura.</p>
              <p><strong className="text-white">C / M / Drag Layar:</strong> Ganti Sudut Kamera (C), Peta Dunia & Misi (M), Putar Kamera 360 Derajat.</p>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Settings, Menu Toggles & Save Reset */}
      {hud && hud.activeModal === 'settings' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-[#0f172a] border border-white/15 rounded-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-lg font-bold font-display text-white">Menu & Pengaturan</h2>
              <button
                onClick={() => engineRef.current?.toggleModal('none')}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between bg-[#090d16] p-3 rounded-xl border border-white/10">
                <div>
                  <div className="text-white font-semibold">Toggle Job Kurir / Driver</div>
                  <div className="text-[11px] text-slate-400">Ambil pekerjaan antar barang lintas kota</div>
                </div>
                <button
                  onClick={() => engineRef.current?.toggleCourierJob()}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                    hud.courierJobActive ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {hud.courierJobActive ? 'Aktif' : 'Nonaktif'}
                </button>
              </div>

              <div className="flex items-center justify-between bg-[#090d16] p-3 rounded-xl border border-white/10">
                <div>
                  <div className="text-white font-semibold">Toggle Misi Petualangan</div>
                  <div className="text-[11px] text-slate-400">Aktifkan atau jeda daftar misi kota</div>
                </div>
                <button
                  onClick={() => engineRef.current?.toggleMissions()}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                    hud.missionsActive ? 'bg-amber-400 text-slate-950' : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {hud.missionsActive ? 'Aktif' : 'Nonaktif'}
                </button>
              </div>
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
                Jelajahi dunia prosedural tak terbatas dengan kota-kota baru, pedesaan, danau, jalan berliku, terowongan bukit, rumah yang bisa dimasuki, hingga kereta wisata lintas kota!
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 text-left bg-[#090d16] p-3.5 rounded-xl border border-white/10 text-xs">
              <div>
                <div className="font-bold text-amber-400">Dunia Tak Terbatas</div>
                <div className="text-slate-400 mt-0.5">Jalan berliku, simpang tiga, jembatan danau & terowongan</div>
              </div>
              <div>
                <div className="font-bold text-sky-400">Rumah & Gedung</div>
                <div className="text-slate-400 mt-0.5">Masuki Mall, Hotel, Minimarket, & rumah-rumah warga</div>
              </div>
              <div>
                <div className="font-bold text-emerald-400">Kereta & Kurir</div>
                <div className="text-slate-400 mt-0.5">Naik kereta keliling 4 stasiun atau aktifkan job kurir</div>
              </div>
            </div>

            {/* Quick Mode Toggles right inside Pause/Start Menu */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                onClick={() => engineRef.current?.toggleCourierJob()}
                className={`py-2 px-3 rounded-xl border font-semibold flex items-center justify-between cursor-pointer ${
                  hud.courierJobActive
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                    : 'bg-[#090d16] border-white/10 text-slate-300'
                }`}
              >
                <span>Mode Kurir</span>
                <span>{hud.courierJobActive ? 'ON' : 'OFF'}</span>
              </button>
              <button
                onClick={() => engineRef.current?.toggleMissions()}
                className={`py-2 px-3 rounded-xl border font-semibold flex items-center justify-between cursor-pointer ${
                  hud.missionsActive
                    ? 'bg-amber-400/20 border-amber-400/60 text-amber-300'
                    : 'bg-[#090d16] border-white/10 text-slate-300'
                }`}
              >
                <span>Mode Misi</span>
                <span>{hud.missionsActive ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <button
                onClick={() => engineRef.current?.startGame()}
                className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold font-display text-sm md:text-base transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Gamepad2 className="w-5 h-5" />
                <span>{hud.started ? 'LANJUTKAN BERMAIN' : 'MULAI PETUALANGAN SEKARANG'}</span>
              </button>
              <button
                onClick={() => {
                  engineRef.current?.startGame();
                  engineRef.current?.toggleModal('character');
                }}
                className="w-full sm:w-auto px-4 py-3.5 rounded-xl bg-pink-500/20 border border-pink-400/50 hover:bg-pink-500/30 text-pink-200 font-semibold text-xs md:text-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <User className="w-4 h-4" />
                <span>Ganti Karakter</span>
              </button>
              <button
                onClick={() => engineRef.current?.toggleModal('controls')}
                className="w-full sm:w-auto px-4 py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs md:text-sm transition-colors cursor-pointer"
              >
                Lihat Kontrol
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Night-to-Morning Sleep Transition Overlay */}
      {hud?.sleepingOverlay && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#050814]/95 p-6 text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center">
            <Moon className="w-8 h-8 text-amber-300" />
          </div>
          <h2 className="text-2xl font-bold font-display text-white">Tidur Nyenyak...</h2>
          <p className="text-xs md:text-sm text-slate-300 max-w-xs">
            Mempercepat waktu malam hingga matahari terbit pagi hari (06:30).
          </p>
        </div>
      )}
    </div>
  );
}

