import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Bus,
  Compass,
  Crosshair,
  List,
  ListChecks,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Search,
  Target,
  X,
} from 'lucide-react';
import {
  CABLE_CAR_LOOP_POINTS,
  CABLE_CAR_STATIONS,
  CAMPING_AREA_BOUNDS,
  CORE_AGRI_SHOP_DEF,
  CORE_BUS_DESTINATIONS,
  CORE_WAREHOUSE_DEF,
  EXPRESS_RAIL_LOOP_POINTS,
  EXPRESS_RAIL_STATIONS,
  GRAND_LAKE_BOUNDS,
  RAIL_LOOP_POINTS,
  SAKURA_PARK_BOUNDS,
  TRAIN_STATIONS,
  getAgriShopsInBounds,
  getCityInfo,
  getCityInfoAt,
  getEastRiverCenterZ,
  getHighlandNatureSpotsInBounds,
  getInterCityRiverCenterX,
  getMacroCellCoords,
  getMacroCellData,
  getMountainTrailsInBounds,
  getPlantationsInBounds,
  getSeaLakePierCoords,
  getSeaLakesInBounds,
  getSeaLakeSvgPolygons,
  getSmallRiverPolylinesInBounds,
  getWarehousesInBounds,
  isHighlandMacroCell,
  isMetropolitanMacroCell,
  isSnowMacroCell,
  isSnowRegionAt,
  resolveBusDestinationAtCoords,
  resolveBusDestinationForCell,
} from '../game/ChunkManager';
import {
  attachLiveStartToRoute,
  computeShortestRoadRoute,
  sampleChevronsAlongPolyline,
} from '../game/RoadRouter';
import { AppLanguage, BusStopDestination, GameHUDState, RemotePlayerState, TRANSIT_FARES } from '../game/types';

export interface MapNavTarget {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  color: string;
  busStop?: BusStopDestination;
}

interface SearchablePlace extends MapNavTarget {
  keywords: string;
  category: 'landmark' | 'transit' | 'shop' | 'city';
}

interface WorldMapModalProps {
  hud: GameHUDState;
  onlinePlayers: RemotePlayerState[];
  language: AppLanguage;
  initialFocusPlace: MapNavTarget | null;
  activeNavTarget: MapNavTarget | null;
  onStartNavigation: (target: MapNavTarget) => void;
  onStopNavigation: () => void;
  onToggleCourierJob: () => void;
  onToggleMissions: () => void;
  onClose: () => void;
  busTransportMode?: boolean;
  onBusDepart?: (dest: BusStopDestination) => void;
  onSwitchToBusList?: () => void;
}

function buildRiverPolylinesForMap(centerX: number, centerZ: number, halfSpan: number) {
  const step = halfSpan > 900 ? 48 : 24;
  const minZ = Math.floor((centerZ - halfSpan - 60) / step) * step;
  const maxZ = Math.ceil((centerZ + halfSpan + 60) / step) * step;
  const northPts: string[] = [];
  const southPts: string[] = [];
  for (let z = minZ; z <= maxZ; z += step) {
    if (z <= 136) {
      northPts.push(`${getInterCityRiverCenterX(z).toFixed(0)},${z}`);
    }
    if (z >= 336) {
      southPts.push(`${getInterCityRiverCenterX(z).toFixed(0)},${z}`);
    }
  }
  const minX = Math.max(134, Math.floor((centerX - halfSpan - 60) / step) * step);
  const maxX = Math.ceil((centerX + halfSpan + 60) / step) * step;
  const eastPts: string[] = [];
  if (maxX >= 134) {
    for (let x = minX; x <= maxX; x += step) {
      eastPts.push(`${x},${getEastRiverCenterZ(x).toFixed(0)}`);
    }
  }
  return {
    northRiver: northPts.join(' '),
    southRiver: southPts.join(' '),
    eastRiver: eastPts.join(' '),
  };
}

const MIN_ZOOM = 0.22;
const MAX_ZOOM = 4.5;
const BASE_SPAN = 960;

export const WorldMapModal: React.FC<WorldMapModalProps> = ({
  hud,
  onlinePlayers,
  language,
  initialFocusPlace,
  activeNavTarget,
  onStartNavigation,
  onStopNavigation,
  onToggleCourierJob,
  onToggleMissions,
  onClose,
  busTransportMode = false,
  onBusDepart,
  onSwitchToBusList,
}) => {
  const isEn = language === 'en';
  const t = (idText: string, enText: string) => (isEn ? enText : idText);

  const px = Number.isFinite(hud?.playerPos?.x) ? hud.playerPos.x : 0;
  const pz = Number.isFinite(hud?.playerPos?.z) ? hud.playerPos.z : 0;
  const rawRot = Number.isFinite(hud?.playerPos?.rot) ? hud.playerPos.rot : 0;
  const headingDeg = 180 - (rawRot * 180) / Math.PI;

  const [panCenter, setPanCenter] = useState<{ x: number; z: number }>(() => {
    if (initialFocusPlace && Number.isFinite(initialFocusPlace.x) && Number.isFinite(initialFocusPlace.z)) {
      return { x: initialFocusPlace.x, z: initialFocusPlace.z };
    }
    if (!busTransportMode && activeNavTarget && Number.isFinite(activeNavTarget.x) && Number.isFinite(activeNavTarget.z)) {
      return { x: (px + activeNavTarget.x) * 0.5, z: (pz + activeNavTarget.z) * 0.5 };
    }
    return { x: px, z: pz };
  });
  const [zoom, setZoom] = useState<number>(busTransportMode ? 0.5 : 1.0);
  const [selectedPlace, setSelectedPlace] = useState<MapNavTarget | null>(
    busTransportMode ? initialFocusPlace || null : initialFocusPlace || activeNavTarget || null
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'landmark' | 'transit' | 'shop' | 'city'>('all');
  const [showMissionsDrawer, setShowMissionsDrawer] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({
    w: typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 720,
  });

  // Pointer drag + pinch-zoom tracking
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStateRef = useRef<{
    isDragging: boolean;
    movedPx: number;
    lastX: number;
    lastY: number;
    pinchStartDist: number;
    pinchStartZoom: number;
  }>({
    isDragging: false,
    movedPx: 0,
    lastX: 0,
    lastY: 0,
    pinchStartDist: 0,
    pinchStartZoom: 1,
  });
  const [isPanning, setIsPanning] = useState(false);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const syncSize = () => {
      try {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setViewportSize({ w: rect.width, h: rect.height });
        }
      } catch {
        // Ignore transient layout read errors
      }
    };
    syncSize();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', syncSize);
    return () => window.removeEventListener('resize', syncSize);
  }, []);

  // Compute aspect-matched world viewBox with strict finite guards
  const safePanX = Number.isFinite(panCenter.x) ? panCenter.x : px;
  const safePanZ = Number.isFinite(panCenter.z) ? panCenter.z : pz;
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1.0;
  const aspect = Math.max(0.4, (viewportSize.w || 1280) / Math.max(1, viewportSize.h || 720));
  const minDimSpan = BASE_SPAN / safeZoom;
  const viewW = aspect >= 1 ? minDimSpan * aspect : minDimSpan;
  const viewH = aspect >= 1 ? minDimSpan : minDimSpan / aspect;
  const viewMinX = safePanX - viewW * 0.5;
  const viewMinZ = safePanZ - viewH * 0.5;

  // Screen-consistent marker scaling: when zooming IN (zoom >= 1), dots scale by 1/zoom
  // so they NEVER grow huge and stay razor-sharp & precise; when zooming OUT, cap max size so dots stay visible.
  const dotScale = zoom >= 1 ? 1 / zoom : Math.min(1.45, 1 / Math.pow(zoom, 0.72));
  const textScale = zoom >= 1 ? 1 / zoom : Math.min(1.3, 1 / Math.pow(zoom, 0.65));
  const uiScale = dotScale;

  const getCompassDir = (dx: number, dz: number) => {
    const ang = (Math.atan2(dx, -dz) * 180) / Math.PI;
    const norm = (ang + 360) % 360;
    const dirs = isEn
      ? ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
      : ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
    return dirs[Math.round(norm / 45) % 8];
  };

  // Dynamic macro-cells covering visible viewport
  const cells = useMemo(() => {
    const { mx: baseMx, mz: baseMz } = getMacroCellCoords(panCenter.x, panCenter.z);
    const maxR = busTransportMode ? 7 : 5;
    const rx = Math.min(maxR, Math.max(2, Math.ceil(viewW / 640) + 1));
    const rz = Math.min(maxR, Math.max(2, Math.ceil(viewH / 640) + 1));
    const list = [];
    for (let dz = -rz; dz <= rz; dz++) {
      for (let dx = -rx; dx <= rx; dx++) {
        list.push(getMacroCellData(baseMx + dx, baseMz + dz));
      }
    }
    return list;
  }, [Math.round(panCenter.x / 80), Math.round(panCenter.z / 80), Math.round(viewW / 200), Math.round(viewH / 200), busTransportMode]);

  const railPointsStr = useMemo(
    () => RAIL_LOOP_POINTS.map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' '),
    []
  );
  const expressRailPointsStr = useMemo(
    () => EXPRESS_RAIL_LOOP_POINTS.map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' '),
    []
  );
  const cableCarPointsStr = useMemo(
    () => CABLE_CAR_LOOP_POINTS.map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' '),
    []
  );
  const worldRivers = useMemo(() => {
    try {
      return buildRiverPolylinesForMap(safePanX, safePanZ, Math.max(viewW, viewH) * 0.65);
    } catch {
      return { northRiver: '', southRiver: '', eastRiver: '' };
    }
  }, [Math.round(safePanX / 60), Math.round(safePanZ / 60), Math.round(Math.max(viewW, viewH) / 150)]);
  const smallRivers = useMemo(() => {
    try {
      return getSmallRiverPolylinesInBounds(safePanX, safePanZ, Math.max(viewW, viewH) * 0.65);
    } catch {
      return [];
    }
  }, [Math.round(safePanX / 60), Math.round(safePanZ / 60), Math.round(Math.max(viewW, viewH) / 150)]);
  const visibleSeaLakes = useMemo(
    () =>
      getSeaLakesInBounds(panCenter.x, panCenter.z, Math.max(viewW, viewH) * 0.68).map((sea) => ({
        sea,
        polys: getSeaLakeSvgPolygons(sea),
        pier: getSeaLakePierCoords(sea),
        isCold: isSnowRegionAt(sea.cx, sea.cz),
      })),
    [Math.round(panCenter.x / 80), Math.round(panCenter.z / 80), Math.round(Math.max(viewW, viewH) / 180)]
  );
  const visibleMountainTrails = useMemo(
    () => getMountainTrailsInBounds(panCenter.x, panCenter.z, Math.max(viewW, viewH) * 0.68),
    [Math.round(panCenter.x / 90), Math.round(panCenter.z / 90), Math.round(Math.max(viewW, viewH) / 180)]
  );
  const visibleHighlandSpots = useMemo(
    () => getHighlandNatureSpotsInBounds(panCenter.x, panCenter.z, Math.max(viewW, viewH) * 0.68),
    [Math.round(panCenter.x / 90), Math.round(panCenter.z / 90), Math.round(Math.max(viewW, viewH) / 180)]
  );
  const visiblePlantations = useMemo(
    () => getPlantationsInBounds(panCenter.x, panCenter.z, Math.max(viewW, viewH) * 0.68),
    [Math.round(panCenter.x / 90), Math.round(panCenter.z / 90), Math.round(Math.max(viewW, viewH) / 180)]
  );
  const visibleWarehouses = useMemo(
    () => getWarehousesInBounds(panCenter.x, panCenter.z, Math.max(viewW, viewH) * 0.68),
    [Math.round(panCenter.x / 90), Math.round(panCenter.z / 90), Math.round(Math.max(viewW, viewH) / 180)]
  );
  const visibleAgriShops = useMemo(
    () => getAgriShopsInBounds(panCenter.x, panCenter.z, Math.max(viewW, viewH) * 0.68),
    [Math.round(panCenter.x / 90), Math.round(panCenter.z / 90), Math.round(Math.max(viewW, viewH) / 180)]
  );

  const courierTarget = hud.activeCourierJob
    ? hud.activeCourierJob.pickedUp
      ? hud.activeCourierJob.dropoffPos
      : hud.activeCourierJob.pickupPos
    : null;
  const rushTarget =
    hud.timedRushMission?.status === 'active' ? hud.timedRushMission.targetPos : undefined;
  const missionTarget =
    rushTarget || (hud.missionsActive ? hud.activeMission?.targetPos : undefined);

  const allBusStops = hud?.busDestinations?.length ? hud.busDestinations : CORE_BUS_DESTINATIONS;

  // Build searchable catalog of all landmarks, shops, stations, bus stops, and surrounding cities
  const searchablePlaces = useMemo<SearchablePlace[]>(() => {
    const places: SearchablePlace[] = [];
    const seenIds = new Set<string>();
    const pushPlace = (item: {
      id: string;
      name: string;
      subtitle: string;
      keywords?: string;
      category: 'landmark' | 'transit' | 'shop' | 'city';
      x: number;
      z: number;
      color: string;
      busStop?: BusStopDestination;
    }) => {
      if (seenIds.has(item.id)) return;
      seenIds.add(item.id);
      places.push({
        ...item,
        keywords: `${item.name} ${item.subtitle} ${item.keywords ?? ''}`.toLowerCase(),
      });
    };

    const coreLandmarks: Array<{
      id: string;
      name: string;
      subtitle: string;
      keywords: string;
      category: 'landmark' | 'transit' | 'shop' | 'city';
      x: number;
      z: number;
      color: string;
    }> = [
      { id: 'lm_danau_biru', name: t('Danau Biru', 'Blue Lake'), subtitle: '[K0] ' + t('Wisata & Mancing', 'Lake & Fishing'), keywords: 'danau lake air mancing perahu', category: 'landmark', x: 108, z: 20, color: '#0284c7' },
      { id: 'lm_danau_raya', name: t('Danau Raya (Grand Lake)', 'Grand Lake'), subtitle: '[K0] ' + t('Danau Besar & Dermaga', 'Big Lake & Pier'), keywords: 'danau raya grand lake perahu mancing', category: 'landmark', x: Math.round((GRAND_LAKE_BOUNDS.minX + GRAND_LAKE_BOUNDS.maxX) * 0.5), z: Math.round((GRAND_LAKE_BOUNDS.minZ + GRAND_LAKE_BOUNDS.maxZ) * 0.5), color: '#0ea5e9' },
      { id: 'lm_wahana', name: t('Taman Wahana Rekreasi', 'Amusement Park'), subtitle: '[K0] ' + t('Bianglala, Perosotan Raksasa, Kora-Kora', 'Ferris Wheel, Spiral Slide, Rides'), keywords: 'wahana rekreasi taman bermain bianglala komidi putar ayunan perosotan', category: 'landmark', x: 73, z: 81, color: '#a855f7' },
      { id: 'lm_giant_slide', name: t('Perosotan Raksasa Berliku', 'Giant Spiral Slide'), subtitle: '[K0] ' + t('Naiki Tangga & Meluncur di Taman Wahana', 'Climb Stairs & Slide at Amusement Park'), keywords: 'perosotan seluncuran tangga wahana taman bermain berliku tinggi', category: 'landmark', x: 85.5, z: 88.2, color: '#ec4899' },
      { id: 'lm_skatepark', name: t('Arena Skateboard & Half-Pipe', 'Skatepark & U-Ramp'), subtitle: '[K0] ' + t('Pinjam Skateboard Gratis · Lintasan Leter U', 'Free Skateboards · U-Shaped Half-Pipe'), keywords: 'skateboard sketboard papan seluncur half pipe leter u skatepark arena bermain gratis', category: 'landmark', x: 21.5, z: 72, color: '#f97316' },
      { id: 'lm_camping', name: t('Bumi Perkemahan Sungai', 'River Camping Ground'), subtitle: '[K0] ' + t('Tenda & Api Unggun', 'Tents & Campfire'), keywords: 'kemah camping tenda api unggun sungai', category: 'landmark', x: Math.round((CAMPING_AREA_BOUNDS.minX + CAMPING_AREA_BOUNDS.maxX) * 0.5), z: Math.round((CAMPING_AREA_BOUNDS.minZ + CAMPING_AREA_BOUNDS.maxZ) * 0.5), color: '#10b981' },
      { id: 'lm_sakura', name: t('Taman Bunga Sakura', 'Sakura Blossom Park'), subtitle: '[K0] ' + t('Taman Sakura & Foto', 'Sakura Garden'), keywords: 'sakura taman bunga park pink', category: 'landmark', x: Math.round((SAKURA_PARK_BOUNDS.minX + SAKURA_PARK_BOUNDS.maxX) * 0.5), z: Math.round((SAKURA_PARK_BOUNDS.minZ + SAKURA_PARK_BOUNDS.maxZ) * 0.5), color: '#f472b6' },
      { id: 'lm_icecream', name: t('Kedai Ice Cream', 'Ice Cream Parlor'), subtitle: '[K0] ' + t('Kedai Jajanan', 'Sweet Shop'), keywords: 'es krim ice cream kedai toko', category: 'shop', x: 17, z: 86, color: '#ec4899' },
      { id: 'lm_cafe', name: t('Kafe & Roti Kota', 'City Cafe & Bakery'), subtitle: '[K0] ' + t('Kafe & Makanan', 'Cafe & Snacks'), keywords: 'kafe cafe kopi roti donat kedai', category: 'shop', x: -17, z: 86, color: '#f59e0b' },
      { id: 'lm_bakso', name: t('Warung Bakso & Mie', 'Meatball & Noodle Stall'), subtitle: '[K0] ' + t('Kuliner Kota', 'Street Food'), keywords: 'bakso mie warung makan kedai', category: 'shop', x: 56, z: -20, color: '#ef4444' },
      { id: 'lm_souvenir', name: t('Toko Suvenir & Jajanan', 'Souvenir & Snack Shop'), subtitle: '[K0] ' + t('Toko Taman', 'Park Shop'), keywords: 'suvenir souvenir toko jajanan', category: 'shop', x: 56, z: 18, color: '#8b5cf6' },
      { id: 'lm_fish_east', name: t('Toko Ikan Timur', 'East Fish Market'), subtitle: '[K0] ' + t('Jual/Beli Ikan Segar', 'Fish Market'), keywords: 'ikan fish pasar toko jual beli', category: 'shop', x: 58, z: 52, color: '#38bdf8' },
      { id: 'lm_fish_south', name: t('Toko Ikan Selatan', 'South Fish Market'), subtitle: '[K0] ' + t('Jual/Beli Ikan Segar', 'Fish Market'), keywords: 'ikan fish pasar toko jual beli', category: 'shop', x: -62, z: 90, color: '#38bdf8' },
      { id: 'lm_showroom', name: t('Showroom Mobil & Motor', 'Vehicle Showroom'), subtitle: '[K0] ' + t('Dealer Kendaraan', 'Car Dealership'), keywords: 'mobil motor showroom toko kendaraan garasi', category: 'shop', x: 18, z: -48, color: '#6366f1' },
      { id: 'lm_bengkel', name: t('Bengkel Kota', 'City Workshop'), subtitle: '[K0] ' + t('Servis Kendaraan', 'Vehicle Repair'), keywords: 'bengkel repair servis workshop', category: 'shop', x: -22, z: 48, color: '#0ea5e9' },
      { id: 'lm_spbu', name: t('SPBU Kota', 'City Gas Station'), subtitle: '[K0] ' + t('Isi Bahan Bakar', 'Refuel Station'), keywords: 'spbu bensin fuel gas pom', category: 'shop', x: -48, z: 22, color: '#f97316' },
      { id: 'lm_minimarket', name: t('Minimarket Barat', 'West Minimarket'), subtitle: '[K0] ' + t('Belanja & Kurir', 'Groceries & Courier'), keywords: 'minimarket toko belanja kurir', category: 'shop', x: -82, z: -18, color: '#22c55e' },
      { id: 'lm_agri_core', name: CORE_AGRI_SHOP_DEF.title, subtitle: '[K0] ' + t('Beli Pupuk & Bibit Pertanian', 'Fertilizer & Farm Seeds Shop'), keywords: 'pupuk bibit tani pertanian toko agri kebun', category: 'shop', x: CORE_AGRI_SHOP_DEF.dropX, z: CORE_AGRI_SHOP_DEF.dropZ, color: '#84cc16' },
      { id: 'lm_warehouse_core', name: CORE_WAREHOUSE_DEF.title, subtitle: '[K0] ' + t('Gudang Hasil Panen Pertanian', 'Farm Harvest Warehouse'), keywords: 'gudang warehouse panen tani kebun hasil pertanian', category: 'landmark', x: CORE_WAREHOUSE_DEF.dropX, z: CORE_WAREHOUSE_DEF.dropZ, color: '#f59e0b' },
      { id: 'lm_helipad', name: t('Helipad Kota Utama', 'Main City Helipad'), subtitle: '[K0] ' + t('Lapangan Helikopter VIP (3500$T)', 'VIP Helicopter Pad (3500$T)'), keywords: 'helipad helicopter helikopter lapangan terbang udara vip', category: 'transit', x: -86, z: 62, color: '#ef4444' },
      { id: 'lm_valley_tunnel', name: t('Terowongan Lembah Gelap', 'Dark Valley Tunnel'), subtitle: '[PORTAL] ' + t('Portal Kota Pribadi & Kota Pemain', 'Personal City & Player Cities Portal'), keywords: 'terowongan lembah gelap tunnel portal kota pribadi valley', category: 'landmark', x: -115, z: 72, color: '#06b6d4' },
    ];
    coreLandmarks.forEach(pushPlace);

    // Highland Hiking Trails, Plantations, Warehouses & Agri Shops
    for (const tr of getMountainTrailsInBounds(px, pz, 1450)) {
      pushPlace({
        id: tr.id,
        name: t(`Jalur Mendaki ${tr.cityName}`, `Hiking Trail ${tr.cityName}`),
        subtitle: tr.isSnow
          ? t('Jalan Setapak Pegunungan Salju · Puncak & Jembatan Sungai', 'Snowy Mountain Trail · Summit & Stream Footbridge')
          : t('Jalan Setapak Pegunungan · Bebatuan, Puncak & Jembatan Kecil', 'Mountain Hiking Trail · Rocks, Summit & Stream Bridge'),
        keywords: `mendaki gunung bukit dataran tinggi jalan setapak hiking trail jembatan sungai bebatuan puncak ${tr.cityName}`,
        category: 'landmark',
        x: Math.round(tr.trailheadX),
        z: Math.round(tr.trailheadZ),
        color: '#f59e0b',
      });
    }
    for (const hs of getHighlandNatureSpotsInBounds(px, pz, 1850)) {
      pushPlace({
        id: hs.id,
        name: hs.title,
        subtitle:
          hs.kind === 'camping'
            ? hs.isSnow
              ? `[${hs.cityCode}] ` + t('Perkemahan Tepi Sungai Dataran Tinggi Salju', 'Snowy Highland Riverside Camping')
              : `[${hs.cityCode}] ` + t('Perkemahan Tepi Sungai Dataran Tinggi', 'Highland Riverside Camping')
            : hs.isSnow
              ? `[${hs.cityCode}] ` + t('Taman Bunga Sakura Dataran Tinggi Salju', 'Snowy Highland Sakura Park')
              : `[${hs.cityCode}] ` + t('Taman Bunga Sakura Dataran Tinggi', 'Highland Sakura Park'),
        keywords:
          hs.kind === 'camping'
            ? `kemah perkemahan camping tenda api unggun sungai dataran tinggi ${hs.isSnow ? 'salju snow' : ''} ${hs.cityCode} ${hs.cityName}`
            : `sakura taman bunga pink sungai dataran tinggi ${hs.isSnow ? 'salju snow' : ''} ${hs.cityCode} ${hs.cityName}`,
        category: 'landmark',
        x: Math.round(hs.x),
        z: Math.round(hs.z),
        color: hs.kind === 'camping' ? '#10b981' : '#f472b6',
      });
    }
    for (const pl of getPlantationsInBounds(px, pz, 1450)) {
      pushPlace({
        id: pl.id,
        name: pl.title,
        subtitle: pl.isHighland
          ? t('Perkebunan Dataran Tinggi · Terima Pupuk & Kirim Panen', 'Highland Plantation · Supply & Harvest Jobs')
          : t('Area Perkebunan · Terima Pupuk & Kirim Panen', 'Plantation · Supply & Harvest Jobs'),
        keywords: `kebun perkebunan teh jagung tomat tani pertanian farm pupuk bibit panen ${pl.title}`,
        category: 'landmark',
        x: Math.round(pl.dropX),
        z: Math.round(pl.dropZ),
        color: '#22c55e',
      });
    }
    for (const wh of getWarehousesInBounds(px, pz, 1450)) {
      pushPlace({
        id: wh.id,
        name: wh.title,
        subtitle: `[${wh.cityCode}] ` + t('Gudang Hasil Tani', 'Harvest Warehouse'),
        keywords: `gudang warehouse hasil tani panen pertanian ${wh.cityCode} ${wh.cityName}`,
        category: 'landmark',
        x: Math.round(wh.dropX),
        z: Math.round(wh.dropZ),
        color: '#f59e0b',
      });
    }
    for (const ag of getAgriShopsInBounds(px, pz, 1450)) {
      pushPlace({
        id: ag.id,
        name: ag.title,
        subtitle: `[${ag.cityCode}] ` + t('Toko Pupuk & Bibit Pertanian', 'Fertilizer & Seed Shop'),
        keywords: `toko pupuk bibit tani pertanian agri ${ag.cityCode} ${ag.cityName}`,
        category: 'shop',
        x: Math.round(ag.dropX),
        z: Math.round(ag.dropZ),
        color: '#84cc16',
      });
    }

    // Random Organic Sea-Like Great Lakes & Sandy Beaches (guides player straight to beachfront pier!)
    const nearbySeaLakes = getSeaLakesInBounds(px, pz, 1850);
    for (const sea of nearbySeaLakes) {
      const pier = getSeaLakePierCoords(sea);
      const isCold = isSnowRegionAt(sea.cx, sea.cz);
      pushPlace({
        id: `sea_${sea.id}`,
        name: sea.name,
        subtitle: isCold
          ? t('Danau Laut Kutub · Pantai & Dermaga Mancing', 'Arctic Sea-Lake · Shore & Fishing Pier')
          : t('Danau Laut · Pantai Pasir, Kelapa & Mancing', 'Sea-Lake · Sandy Beach, Palms & Fishing'),
        keywords: `pantai laut danau besar samudra teluk laguna pasir beach sea ocean mancing perahu dermaga ${sea.name}`,
        category: 'landmark',
        x: Math.round(pier.shoreX),
        z: Math.round(pier.shoreZ),
        color: '#0ea5e9',
      });
    }

    for (const stop of allBusStops) {
      pushPlace({
        id: `bus_${stop.id}`,
        name: stop.name,
        subtitle: `[${stop.cityCode}] ${stop.isTerminal ? t('Terminal Bus', 'Bus Terminal') : t('Halte Bus', 'Bus Stop')}`,
        keywords: `bus halte terminal ${stop.cityCode} ${stop.cityName}`,
        category: 'transit',
        x: stop.x,
        z: stop.z,
        color: stop.isTerminal ? '#0ea5e9' : '#22d3ee',
        busStop: stop,
      });
    }

    for (const st of TRAIN_STATIONS) {
      pushPlace({
        id: `train_${st.id}`,
        name: st.name,
        subtitle: `${st.cityName} · ${t('Stasiun Kereta Api', 'City Train Station')}`,
        keywords: `kereta stasiun train rel ${st.cityName}`,
        category: 'transit',
        x: st.x,
        z: st.z,
        color: '#f59e0b',
      });
    }

    for (const est of EXPRESS_RAIL_STATIONS) {
      pushPlace({
        id: `exp_${est.id}`,
        name: est.name,
        subtitle: `[${est.cityCode}] ${
          est.isUnderground
            ? t('Stasiun Bawah Tanah Kereta Cepat', 'Underground Bullet Train Station')
            : t('Stasiun Kereta Cepat Metropolitan', 'Metro Express Bullet Train Station')
        }`,
        keywords: `kereta cepat express bullet train bawah tanah subway metropolis ${est.cityCode} ${est.cityName}`,
        category: 'transit',
        x: est.x,
        z: est.z,
        color: '#10b981',
      });
    }

    for (const cs of CABLE_CAR_STATIONS) {
      pushPlace({
        id: `krl_${cs.name}`,
        name: cs.name,
        subtitle: t('Stasiun KRL Gantung / Monorel', 'Sky Monorail Station'),
        keywords: 'krl gantung monorel stasiun sky',
        category: 'transit',
        x: cs.x,
        z: cs.z,
        color: '#22d3ee',
      });
    }

    const curatedFarCities: [number, number][] = [
      [3, 1],
      [-3, 1],
      [0, 4],
      [0, -4],
      [-2, -2],
      [2, -2],
      [-1, -3],
      [1, -3],
      [-2, 0],
      [3, -2],
      [2, 0],
      [-1, 2],
      [-2, 2],
      [1, 3],
    ];
    for (const [mx, mz] of curatedFarCities) {
      const info = getCityInfo(mx, mz);
      const isMetro = isMetropolitanMacroCell(mx, mz);
      const snowCity = isSnowMacroCell(mx, mz);
      const highlandCity = isHighlandMacroCell(mx, mz);
      pushPlace({
        id: `city_${mx}_${mz}`,
        name: `[${info.code}] ${info.name}`,
        subtitle: isMetro
          ? t(
              'Kota Metropolitan · Blok Rapat & Pencakar Langit 2x',
              'Metropolitan City · Dense Blocks & 2x Mega-Skyscrapers'
            )
          : snowCity && highlandCity
            ? t('Dataran Tinggi Salju · Sungai, Kemah & Sakura', 'Snowy Highlands · Stream, Camping & Sakura')
            : highlandCity
              ? t('Dataran Tinggi · Sungai, Kemah & Sakura', 'Highlands · Stream, Camping & Sakura')
              : t('Kota & Distrik', 'City District'),
        keywords: `kota city ${info.code} ${isMetro ? 'metropolis metropolitan gedung tinggi pencakar langit rapat' : ''} ${snowCity ? 'salju snow' : ''} ${highlandCity ? 'dataran tinggi gunung bukit kemah sakura highland' : ''}`,
        category: 'city',
        x: mx * 320,
        z: mz * 320,
        color: isMetro ? '#a855f7' : snowCity ? '#bae6fd' : highlandCity ? '#f59e0b' : '#34d399',
      });
    }

    const { mx: playerMx, mz: playerMz } = getMacroCellCoords(px, pz);
    for (let dz = -4; dz <= 4; dz++) {
      for (let dx = -4; dx <= 4; dx++) {
        const mx = playerMx + dx;
        const mz = playerMz + dz;
        const info = getCityInfo(mx, mz);
        const metroCity = isMetropolitanMacroCell(mx, mz);
        const snowCity = isSnowMacroCell(mx, mz);
        const highlandCity = isHighlandMacroCell(mx, mz);
        pushPlace({
          id: `city_${mx}_${mz}`,
          name: `[${info.code}] ${info.name}`,
          subtitle: metroCity
            ? t(
                'Kota Metropolitan · Blok Rapat & Pencakar Langit 2x',
                'Metropolitan City · Dense Blocks & 2x Mega-Skyscrapers'
              )
            : snowCity
              ? highlandCity
                ? t('Pegunungan Salju (Dataran Tinggi)', 'Snowy Mountain Highlands')
                : t('Wilayah Kota Salju', 'Snowy City Region')
              : highlandCity
                ? t('Wilayah Dataran Tinggi & Pegunungan', 'Highland Mountain District')
                : t('Kota & Distrik', 'City District'),
          keywords: `kota city ${info.code} ${metroCity ? 'metropolis metropolitan gedung tinggi pencakar langit rapat' : ''} ${snowCity ? 'salju snow' : ''} ${highlandCity ? 'dataran tinggi gunung bukit tanjakan highland mountain' : ''}`,
          category: 'city',
          x: mx * 320,
          z: mz * 320,
          color: metroCity ? '#a855f7' : snowCity ? '#bae6fd' : highlandCity ? '#f59e0b' : '#34d399',
        });
      }
    }

    return places;
  }, [allBusStops, Math.round(px / 160), Math.round(pz / 160), language]);

  const qTrim = searchQuery.trim().toLowerCase();
  const filteredPlaces = useMemo(() => {
    return searchablePlaces
      .filter((pl) => (categoryFilter === 'all' ? true : pl.category === categoryFilter))
      .filter((pl) => (!qTrim ? true : pl.keywords.includes(qTrim)))
      .map((pl) => ({
        ...pl,
        dist: Math.hypot(pl.x - px, pl.z - pz),
      }))
      .sort((a, b) => {
        if (qTrim) {
          const aStarts = a.name.toLowerCase().startsWith(qTrim) ? 0 : 1;
          const bStarts = b.name.toLowerCase().startsWith(qTrim) ? 0 : 1;
          if (aStarts !== bStarts) return aStarts - bStarts;
        }
        return a.dist - b.dist;
      });
  }, [searchablePlaces, categoryFilter, qTrim, Math.round(px / 20), Math.round(pz / 20)]);

  const selectPlaceAndFocus = (place: MapNavTarget, autoZoom = true) => {
    setSelectedPlace(place);
    setPanCenter({ x: place.x, z: place.z });
    if (autoZoom && zoom < 1.1) {
      setZoom(1.25);
    }
    setSearchOpen(false);
  };

  const handleZoomBy = (factor: number, focusScreenX?: number, focusScreenY?: number) => {
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom * factor));
    if (Math.abs(nextZoom - zoom) < 0.001) return;

    if (focusScreenX !== undefined && focusScreenY !== undefined && viewportRef.current) {
      const rect = viewportRef.current.getBoundingClientRect();
      const nx = (focusScreenX - rect.left) / Math.max(1, rect.width) - 0.5;
      const ny = (focusScreenY - rect.top) / Math.max(1, rect.height) - 0.5;

      const worldXBefore = panCenter.x + nx * viewW;
      const worldZBefore = panCenter.z + ny * viewH;

      const nextMinSpan = BASE_SPAN / nextZoom;
      const nextViewW = aspect >= 1 ? nextMinSpan * aspect : nextMinSpan;
      const nextViewH = aspect >= 1 ? nextMinSpan : nextMinSpan / aspect;

      setPanCenter({
        x: worldXBefore - nx * nextViewW,
        z: worldZBefore - ny * nextViewH,
      });
    }
    setZoom(nextZoom);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    handleZoomBy(factor, e.clientX, e.clientY);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic/cancelled pointer capture errors on mobile browsers
    }
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 1) {
      dragStateRef.current = {
        isDragging: true,
        movedPx: 0,
        lastX: e.clientX,
        lastY: e.clientY,
        pinchStartDist: 0,
        pinchStartZoom: zoom,
      };
      setIsPanning(true);
    } else if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      dragStateRef.current.pinchStartDist = Math.max(10, dist);
      dragStateRef.current.pinchStartZoom = zoom;
      dragStateRef.current.movedPx = 999; // Suppress click pin drop during pinch
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (dragStateRef.current.pinchStartDist > 0) {
        const nextZoom = Math.max(
          MIN_ZOOM,
          Math.min(MAX_ZOOM, dragStateRef.current.pinchStartZoom * (dist / dragStateRef.current.pinchStartDist))
        );
        setZoom(nextZoom);
      }
      return;
    }

    if (!dragStateRef.current.isDragging || !viewportRef.current) return;
    const dxPx = e.clientX - dragStateRef.current.lastX;
    const dyPx = e.clientY - dragStateRef.current.lastY;
    dragStateRef.current.lastX = e.clientX;
    dragStateRef.current.lastY = e.clientY;
    dragStateRef.current.movedPx += Math.hypot(dxPx, dyPx);

    const rect = viewportRef.current.getBoundingClientRect();
    const worldDx = (dxPx / Math.max(1, rect.width)) * viewW;
    const worldDz = (dyPx / Math.max(1, rect.height)) * viewH;

    setPanCenter((prev) => ({
      x: prev.x - worldDx,
      z: prev.z - worldDz,
    }));
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const wasTap =
      activePointersRef.current.size === 1 &&
      dragStateRef.current.isDragging &&
      dragStateRef.current.movedPx < 7;

    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size === 0) {
      dragStateRef.current.isDragging = false;
      setIsPanning(false);
    }

    // Tap/click on the map canvas selects nearest POI within tap radius or drops a custom pin
    if (wasTap && viewportRef.current) {
      const rect = viewportRef.current.getBoundingClientRect();
      const tapWorldX = viewMinX + ((e.clientX - rect.left) / Math.max(1, rect.width)) * viewW;
      const tapWorldZ = viewMinZ + ((e.clientY - rect.top) / Math.max(1, rect.height)) * viewH;

      // Check if user tapped close to an existing named POI (precision scales cleanly with zoom!)
      const hitRadius = Math.max(8, (busTransportMode ? 28 : 22) * dotScale);
      let nearestPoi: SearchablePlace | null = null;
      let nearestDist = hitRadius;
      for (const pl of searchablePlaces) {
        if (!busTransportMode && pl.category === 'city') continue;
        const d = Math.hypot(pl.x - tapWorldX, pl.z - tapWorldZ);
        if (d < nearestDist) {
          nearestDist = d;
          nearestPoi = pl;
        }
      }

      if (nearestPoi) {
        setSelectedPlace({
          id: nearestPoi.id,
          name: nearestPoi.name,
          subtitle: nearestPoi.subtitle,
          x: nearestPoi.x,
          z: nearestPoi.z,
          color: nearestPoi.color,
          busStop: nearestPoi.busStop,
        });
      } else {
        const rx = Math.round(tapWorldX);
        const rz = Math.round(tapWorldZ);
        const cInfo = getCityInfoAt(rx, rz);
        const isMetro = isMetropolitanMacroCell(cInfo.mx, cInfo.mz);
        const isSnow = isSnowMacroCell(cInfo.mx, cInfo.mz);
        const isHighland = isHighlandMacroCell(cInfo.mx, cInfo.mz);
        setSelectedPlace({
          id: busTransportMode ? `bus_pick_${cInfo.mx}_${cInfo.mz}_${rx}_${rz}` : `pin_${rx}_${rz}`,
          name: busTransportMode
            ? `[${cInfo.code}] ${cInfo.name}`
            : t(`Titik Peta [${cInfo.code}]`, `Map Pin [${cInfo.code}]`),
          subtitle: busTransportMode
            ? `${
                isMetro
                  ? t('Kota Metropolitan', 'Metropolitan City')
                  : isSnow && isHighland
                    ? t('Dataran Tinggi Salju', 'Snowy Highlands')
                    : isHighland
                      ? t('Dataran Tinggi', 'Highlands')
                      : isSnow
                        ? t('Wilayah Salju', 'Snow Region')
                        : t('Tujuan Bus Antar-Kota', 'Inter-City Bus Destination')
              } · X:${rx}, Z:${rz}`
            : `${cInfo.name} · X:${rx}, Z:${rz}`,
          x: rx,
          z: rz,
          color: isMetro ? '#a855f7' : isSnow ? '#bae6fd' : isHighland ? '#f59e0b' : '#38bdf8',
        });
      }
      setSearchOpen(false);
    }
  };

  const previewTarget = busTransportMode ? selectedPlace : selectedPlace || activeNavTarget;
  const resolvedBusTarget = useMemo<BusStopDestination | null>(() => {
    if (!busTransportMode || !previewTarget) return null;
    if (previewTarget.busStop) return previewTarget.busStop;
    const cityMatch = /^city_(-?\d+)_(-?\d+)$/.exec(previewTarget.id);
    if (cityMatch) {
      return resolveBusDestinationForCell(Number(cityMatch[1]), Number(cityMatch[2]));
    }
    const isCamping = previewTarget.id.startsWith('hspot_camping_') || previewTarget.id === 'lm_camping';
    const isSakura = previewTarget.id.startsWith('hspot_sakura_') || previewTarget.id === 'lm_sakura';
    return resolveBusDestinationAtCoords(
      previewTarget.x,
      previewTarget.z,
      previewTarget.id.startsWith('bus_pick_') ? undefined : previewTarget.name,
      isCamping ? 'kemah' : isSakura ? 'taman' : undefined
    );
  }, [busTransportMode, previewTarget]);
  const isSelectedAlreadyGuided = Boolean(
    selectedPlace &&
      activeNavTarget &&
      selectedPlace.id === activeNavTarget.id &&
      Math.hypot(selectedPlace.x - activeNavTarget.x, selectedPlace.z - activeNavTarget.z) < 2
  );

  // Shortest road-following A* route from player to selected/guided destination
  const baseRoadRoute = useMemo(() => {
    if (!previewTarget || !Number.isFinite(previewTarget.x) || !Number.isFinite(previewTarget.z)) return null;
    try {
      return computeShortestRoadRoute(px, pz, previewTarget.x, previewTarget.z);
    } catch {
      return null;
    }
  }, [
    previewTarget?.id,
    previewTarget?.x,
    previewTarget?.z,
    Math.round(px / 5),
    Math.round(pz / 5),
  ]);

  const liveRoadRoute = useMemo(() => {
    if (!baseRoadRoute) return null;
    try {
      return attachLiveStartToRoute(baseRoadRoute, px, pz);
    } catch {
      return baseRoadRoute;
    }
  }, [baseRoadRoute, px, pz]);

  const routePointsStr = useMemo(() => {
    if (!liveRoadRoute || liveRoadRoute.points.length < 2) return '';
    return liveRoadRoute.points.map((pt) => `${pt.x.toFixed(1)},${pt.z.toFixed(1)}`).join(' ');
  }, [liveRoadRoute]);

  const routeChevrons = useMemo(() => {
    if (!liveRoadRoute || liveRoadRoute.points.length < 2) return [];
    const spacing = Math.max(48, 92 * uiScale);
    return sampleChevronsAlongPolyline(liveRoadRoute.points, spacing, 40, {
      minX: viewMinX - 40,
      maxX: viewMinX + viewW + 40,
      minZ: viewMinZ - 40,
      maxZ: viewMinZ + viewH + 40,
    });
  }, [liveRoadRoute, uiScale, viewMinX, viewMinZ, viewW, viewH]);

  return (
    <div className="fixed inset-0 z-40 bg-[#07111d] flex flex-col overflow-hidden select-none">
      {/* Full-Screen Interactive Pan & Zoom SVG Map Viewport */}
      <div
        ref={viewportRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        className={`relative w-full h-full bg-[#153123] touch-none ${
          isPanning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <svg
          viewBox={`${viewMinX} ${viewMinZ} ${viewW} ${viewH}`}
          className="w-full h-full block"
          preserveAspectRatio="none"
        >
          {/* Procedural Macro-Cells: Highland Terrains, Snow Regions, City Hubs & Small Lakes */}
          {cells.map((cell) => {
            const isSnow = isSnowMacroCell(cell.mx, cell.mz);
            const isHighland = isHighlandMacroCell(cell.mx, cell.mz);
            return (
              <g key={`bg-${cell.mx},${cell.mz}`}>
                {isHighland && !isSnow && (
                  <rect
                    x={cell.mx * 320 - 160}
                    y={cell.mz * 320 - 160}
                    width={320}
                    height={320}
                    fill="#7c5627"
                    stroke="#f59e0b"
                    strokeWidth={3.5}
                    strokeDasharray="16 8"
                    opacity={0.78}
                  />
                )}
                {isSnow && (
                  <rect
                    x={cell.mx * 320 - 160}
                    y={cell.mz * 320 - 160}
                    width={320}
                    height={320}
                    fill="#cbd5e1"
                    stroke={isHighland ? '#64748b' : 'none'}
                    strokeWidth={isHighland ? 3.5 : 0}
                    strokeDasharray={isHighland ? '16 8' : undefined}
                    opacity={0.78}
                  />
                )}
                {cell.biome === 'city' && (
                  <circle
                    cx={cell.hubX}
                    cy={cell.hubZ}
                    r={82}
                    fill={isSnow ? '#64748b' : isHighland ? '#443222' : '#263549'}
                    opacity={0.72}
                  />
                )}
                {cell.lake && (
                  <circle
                    cx={cell.lake.x}
                    cy={cell.lake.z}
                    r={cell.lake.r}
                    fill={isSnow ? '#7dd3fc' : '#0ea5e9'}
                    opacity={0.85}
                  />
                )}
              </g>
            );
          })}

          {/* Plantations (Perkebunan) & Mountain Hiking Trails (Jalan Setapak & Jembatan) */}
          {visiblePlantations.map((pl) => (
            <g key={`pl-${pl.id}`} transform={`translate(${pl.x}, ${pl.z})`}>
              <rect
                x={-20}
                y={-15}
                width={40}
                height={30}
                rx={4}
                fill="#15803d"
                stroke="#a3e635"
                strokeWidth={2.2}
                opacity={0.92}
              />
              <line x1={-14} y1={-6} x2={14} y2={-6} stroke="#84cc16" strokeWidth={2} />
              <line x1={-14} y1={0} x2={14} y2={0} stroke="#84cc16" strokeWidth={2} />
              <line x1={-14} y1={6} x2={14} y2={6} stroke="#84cc16" strokeWidth={2} />
              {zoom >= 0.9 && (
                <text
                  y={-21 * textScale}
                  textAnchor="middle"
                  fill="#bef264"
                  fontSize={12 * textScale}
                  fontWeight="bold"
                >
                  Kebun
                </text>
              )}
            </g>
          ))}
          {visibleMountainTrails.map((tr) => (
            <g key={`tr-${tr.id}`}>
              <polyline
                points={tr.points.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(' ')}
                fill="none"
                stroke="#fbbf24"
                strokeWidth={Math.max(3, 4.5 * dotScale)}
                strokeDasharray="6 5"
                strokeLinecap="round"
              />
              <line
                x1={tr.streamA.x}
                y1={tr.streamA.z}
                x2={tr.streamB.x}
                y2={tr.streamB.z}
                stroke="#38bdf8"
                strokeWidth={Math.max(4, 6 * dotScale)}
                strokeLinecap="round"
              />
              <circle
                cx={tr.bridgeX}
                cy={tr.bridgeZ}
                r={5 * dotScale}
                fill="#d97706"
                stroke="#fef3c7"
                strokeWidth={1.6 * dotScale}
              />
              <polygon
                points={`${tr.summitX},${tr.summitZ - 9 * dotScale} ${tr.summitX - 7 * dotScale},${tr.summitZ + 5 * dotScale} ${tr.summitX + 7 * dotScale},${tr.summitZ + 5 * dotScale}`}
                fill="#f59e0b"
                stroke="#ffffff"
                strokeWidth={1.6 * dotScale}
              />
            </g>
          ))}
          {/* Highland Riverside Camping Grounds & Highland Sakura Blossom Parks */}
          {visibleHighlandSpots.map((hs) => (
            <g key={`hs-${hs.id}`} transform={`translate(${hs.x}, ${hs.z})`}>
              <circle
                r={11.5 * Math.min(1.25, Math.max(0.75, dotScale))}
                fill={hs.kind === 'camping' ? '#14532d' : '#831843'}
                stroke={hs.kind === 'camping' ? '#fb923c' : '#f9a8d4'}
                strokeWidth={2.4 * dotScale}
                opacity={0.94}
              />
              {hs.kind === 'camping' ? (
                <polygon
                  points={`0,${-5.5 * dotScale} ${-5 * dotScale},${4.5 * dotScale} ${5 * dotScale},${4.5 * dotScale}`}
                  fill="#fb923c"
                  stroke="#fef3c7"
                  strokeWidth={1.3 * dotScale}
                />
              ) : (
                <circle r={4.8 * dotScale} fill="#f472b6" stroke="#fce7f3" strokeWidth={1.4 * dotScale} />
              )}
              {zoom >= 0.72 && (
                <text
                  y={18 * textScale}
                  textAnchor="middle"
                  fill={hs.kind === 'camping' ? '#fde68a' : '#fbcfe8'}
                  fontSize={12.5 * textScale}
                  fontWeight="bold"
                  stroke="#090d16"
                  strokeWidth={2.6 * textScale}
                  paintOrder="stroke"
                >
                  {hs.kind === 'camping' ? 'KEMAH' : 'SAKURA'}
                </text>
              )}
            </g>
          ))}

          {/* Organic Non-Rectangular Sea-Like Great Lakes with Golden Sandy Beaches & Fishing Piers */}
          {visibleSeaLakes.map(({ sea, polys, pier, isCold }) => (
            <g key={`sea-${sea.id}`}>
              <polygon
                points={polys.beachPoints}
                fill={isCold ? '#d6d3d1' : '#f0cf7b'}
                stroke={isCold ? '#e2e8f0' : '#eab308'}
                strokeWidth={3}
                opacity={0.94}
              />
              <polygon
                points={polys.waterPoints}
                fill={isCold ? '#38bdf8' : '#0284c7'}
                stroke="#7dd3fc"
                strokeWidth={2.5}
                opacity={0.94}
              />
              <polygon
                points={polys.deepPoints}
                fill={isCold ? '#0284c7' : '#0369a1'}
                opacity={0.82}
              />
              {/* Beachfront wooden fishing pier */}
              <line
                x1={pier.shoreX}
                y1={pier.shoreZ}
                x2={pier.tipX}
                y2={pier.tipZ}
                stroke="#b45309"
                strokeWidth={7}
                strokeLinecap="round"
              />
              <circle
                cx={pier.shoreX}
                cy={pier.shoreZ}
                r={5.5 * dotScale}
                fill="#facc15"
                stroke="#0f172a"
                strokeWidth={1.8 * dotScale}
              />
            </g>
          ))}

          {/* Procedural Winding Curvy Roads & City Labels (drawn above sea-lakes so coastal bridges stay crisp) */}
          {cells.map((cell) => {
            const isSnow = isSnowMacroCell(cell.mx, cell.mz);
            const isMetro = isMetropolitanMacroCell(cell.mx, cell.mz);
            const cInfo = cell.biome !== 'core' ? getCityInfo(cell.mx, cell.mz) : null;
            return (
              <g key={`rd-${cell.mx},${cell.mz}`}>
                {isMetro && (
                  <rect
                    x={cell.hubX - 98}
                    y={cell.hubZ - 98}
                    width={196}
                    height={196}
                    rx={18}
                    fill="#312e81"
                    fillOpacity={0.34}
                    stroke="#a855f7"
                    strokeWidth={4}
                    strokeDasharray="12 7"
                  />
                )}
                <g stroke="#475569" strokeWidth={18} strokeLinecap="round" fill="none">
                  {cell.roadSegs.map((s, idx) => (
                    <line key={idx} x1={s.ax} y1={s.az} x2={s.bx} y2={s.bz} />
                  ))}
                </g>
                {cInfo && (
                  <text
                    x={cell.hubX}
                    y={cell.hubZ - 22 * textScale}
                    textAnchor="middle"
                    fill={isMetro ? '#e9d5ff' : isSnow ? '#0f172a' : '#e2e8f0'}
                    fontSize={(isMetro ? 22 : 20) * textScale}
                    fontWeight="bold"
                    stroke={isMetro ? '#3b0764' : undefined}
                    strokeWidth={isMetro ? 3.5 * textScale : undefined}
                    paintOrder={isMetro ? 'stroke' : undefined}
                    opacity={0.96}
                  >
                    [{cInfo.code}] {cInfo.name.replace(/Kota |Desa |Danau |Bukit /g, '')}
                  </text>
                )}
              </g>
            );
          })}

          {/* Sea-Lake & Beach Name Labels */}
          {visibleSeaLakes.map(({ sea }) => (
            <text
              key={`sealbl-${sea.id}`}
              x={sea.cx}
              y={sea.cz + 6 * textScale}
              textAnchor="middle"
              fill="#e0f2fe"
              fontSize={19 * textScale}
              fontWeight="bold"
              stroke="#07223a"
              strokeWidth={4 * textScale}
              paintOrder="stroke"
              opacity={0.96}
            >
              {sea.name.toUpperCase()}
            </text>
          ))}

          {/* Core City Landmarks, Grand Lake, Main & Small City Rivers & Street Grid */}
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
          <g fill="none" stroke="#0ea5e9" strokeWidth={24} strokeLinecap="round" strokeLinejoin="round" opacity={0.88}>
            {worldRivers.northRiver && <polyline points={worldRivers.northRiver} />}
            {worldRivers.southRiver && <polyline points={worldRivers.southRiver} />}
            {worldRivers.eastRiver && <polyline points={worldRivers.eastRiver} />}
          </g>
          {/* Small City Rivers ("Sungai Kecil") flowing across almost every outer city */}
          <g fill="none" stroke="#38bdf8" strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" opacity={0.86}>
            {smallRivers.map((pts, idx) => (
              <polyline key={`sr-${idx}`} points={pts} />
            ))}
          </g>
          <circle cx={108} cy={20} r={36} fill="#0ea5e9" opacity={0.88} />

          {/* Core City Road Grid */}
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

          {/* Bridges */}
          <line x1={0} y1={-92.5} x2={0} y2={-47.5} stroke="#f59e0b" strokeWidth={17} strokeLinecap="round" />
          <line x1={0} y1={-92.5} x2={0} y2={-47.5} stroke="#64748b" strokeWidth={11} strokeLinecap="round" />
          <line x1={112} y1={-105} x2={161} y2={-105} stroke="#e2e8f0" strokeWidth={16} strokeLinecap="round" />
          <line x1={112} y1={-105} x2={161} y2={-105} stroke="#64748b" strokeWidth={10} strokeLinecap="round" />
          <line x1={0} y1={105} x2={0} y2={365} stroke="#f8fafc" strokeWidth={15} strokeLinecap="round" />
          <line x1={0} y1={105} x2={0} y2={365} stroke="#ef4444" strokeWidth={4} strokeDasharray="14 10" />

          {/* Helipad & Dark Valley Tunnel */}
          <g transform={`translate(-86, 62)`}>
            <rect
              x={-8 * dotScale}
              y={-8 * dotScale}
              width={16 * dotScale}
              height={16 * dotScale}
              rx={2 * dotScale}
              fill="#1e293b"
              stroke="#facc15"
              strokeWidth={2.2 * dotScale}
            />
            <text y={4 * dotScale} textAnchor="middle" fill="#f8fafc" fontSize={11 * dotScale} fontWeight="bold">
              H
            </text>
          </g>
          <g transform={`translate(-115, 72)`}>
            <circle r={9.5 * dotScale} fill="#0891b2" stroke="#e0f2fe" strokeWidth={2.4 * dotScale} />
            <text y={21 * textScale} textAnchor="middle" fill="#67e8f9" fontSize={13 * textScale} fontWeight="bold">
              PORTAL
            </text>
          </g>

          <text x={0} y={8} textAnchor="middle" fill="#f8fafc" fontSize={23 * textScale} fontWeight="bold">
            [K0] KOTA UTAMA
          </text>
          <text x={0} y={240} textAnchor="middle" fill="#e0f2fe" fontSize={20 * textScale} fontWeight="bold">
            DANAU RAYA [K0]
          </text>

          {/* Inter-City Suspended Monorail / KRL Gantung Aerial Loop & Stations */}
          <polygon points={cableCarPointsStr} fill="none" stroke="#22d3ee" strokeWidth={Math.min(7, 6.5 * dotScale + 1.5)} opacity={0.85} />
          {CABLE_CAR_STATIONS.map((st) => (
            <g key={st.id} transform={`translate(${st.x}, ${st.z})`}>
              <rect
                x={-9.5 * dotScale}
                y={-9.5 * dotScale}
                width={19 * dotScale}
                height={19 * dotScale}
                rx={4 * dotScale}
                fill="#0284c7"
                stroke="#f8fafc"
                strokeWidth={2.6 * dotScale}
              />
              {zoom >= 0.7 && (
                <text y={24 * textScale} textAnchor="middle" fill="#67e8f9" fontSize={14 * textScale} fontWeight="bold">
                  {st.name.replace('Stasiun KRL Gantung ', 'KRL ')}
                </text>
              )}
            </g>
          ))}
          <circle cx={hud.cableCarPos.x} cy={hud.cableCarPos.z} r={10 * dotScale} fill="#facc15" stroke="#0284c7" strokeWidth={2.8 * dotScale} />

          {/* Metropolitan High-Speed Express Bullet Train Loop & Underground Stations */}
          <polygon
            points={expressRailPointsStr}
            fill="none"
            stroke="#10b981"
            strokeWidth={Math.min(7.5, 6.2 * dotScale + 1.5)}
            strokeDasharray="20 8"
            opacity={0.88}
          />
          {EXPRESS_RAIL_STATIONS.map((est) => (
            <g key={est.id} transform={`translate(${est.x}, ${est.z})`}>
              <rect
                x={-11 * dotScale}
                y={-9 * dotScale}
                width={22 * dotScale}
                height={18 * dotScale}
                rx={est.isUnderground ? 2 * dotScale : 6 * dotScale}
                fill={est.isUnderground ? '#064e3b' : '#059669'}
                stroke="#34d399"
                strokeWidth={2.6 * dotScale}
              />
              <text
                y={22 * textScale}
                textAnchor="middle"
                fill="#6ee7b7"
                fontSize={14 * textScale}
                fontWeight="bold"
              >
                {est.isUnderground ? `SUBWAY ${est.cityCode}` : 'KERETA CEPAT K0'}
              </text>
            </g>
          ))}
          <circle
            cx={hud.expressTrainPos.x}
            cy={hud.expressTrainPos.z}
            r={10.5 * dotScale}
            fill="#34d399"
            stroke="#0f172a"
            strokeWidth={2.8 * dotScale}
          />

          {/* Grand Railway Loop & Inter-City Stations */}
          <polygon points={railPointsStr} fill="none" stroke="#f59e0b" strokeWidth={Math.min(7.5, 6.5 * dotScale + 1.5)} strokeDasharray="16 10" />
          {TRAIN_STATIONS.map((st) => (
            <g key={st.id} transform={`translate(${st.x}, ${st.z})`}>
              <rect
                x={-11.5 * dotScale}
                y={-8.5 * dotScale}
                width={23 * dotScale}
                height={17 * dotScale}
                rx={3.5 * dotScale}
                fill="#1d4ed8"
                stroke="#fbbf24"
                strokeWidth={2.6 * dotScale}
              />
              <text y={-14 * textScale} textAnchor="middle" fill="#93c5fd" fontSize={16 * textScale} fontWeight="bold">
                {st.name}
              </text>
            </g>
          ))}
          <circle cx={hud.trainPos.x} cy={hud.trainPos.z} r={10.5 * dotScale} fill="#ef4444" stroke="#ffffff" strokeWidth={2.8 * dotScale} />

          {/* Wooden Footbridge, Camping Area & Sakura Park */}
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
              <circle key={`wcmp-${idx}`} cx={cx} cy={cz} r={4.2 * dotScale} fill="#fb923c" stroke="#fef3c7" strokeWidth={1.5 * dotScale} />
            ))}
            <text x={193} y={50} textAnchor="middle" fill="#fde68a" fontSize={15 * textScale} fontWeight="bold">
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
            <text x={217} y={248} textAnchor="middle" fill="#fbcfe8" fontSize={16 * textScale} fontWeight="bold">
              TAMAN SAKURA
            </text>
          </g>

          {/* Shops, Fish Markets & Amusement Park (capped precision dots!) */}
          <circle cx={58} cy={52} r={7.5 * dotScale} fill="#06b6d4" stroke="#ffffff" strokeWidth={2 * dotScale} />
          <circle cx={-62} cy={90} r={7.5 * dotScale} fill="#06b6d4" stroke="#ffffff" strokeWidth={2 * dotScale} />
          <circle cx={17} cy={86} r={7.5 * dotScale} fill="#ec4899" stroke="#ffffff" strokeWidth={2 * dotScale} />
          <circle cx={-17} cy={86} r={7.5 * dotScale} fill="#f59e0b" stroke="#ffffff" strokeWidth={2 * dotScale} />
          <circle cx={56} cy={-20} r={7.5 * dotScale} fill="#ef4444" stroke="#ffffff" strokeWidth={2 * dotScale} />
          <circle cx={56} cy={18} r={7.5 * dotScale} fill="#14b8a6" stroke="#ffffff" strokeWidth={2 * dotScale} />
          <circle cx={18} cy={-48} r={7.5 * dotScale} fill="#6366f1" stroke="#ffffff" strokeWidth={2 * dotScale} />
          <circle cx={-22} cy={48} r={7.5 * dotScale} fill="#0ea5e9" stroke="#ffffff" strokeWidth={2 * dotScale} />
          <circle cx={-48} cy={22} r={7.5 * dotScale} fill="#f97316" stroke="#ffffff" strokeWidth={2 * dotScale} />
          <circle cx={-82} cy={-18} r={7.5 * dotScale} fill="#22c55e" stroke="#ffffff" strokeWidth={2 * dotScale} />
          <circle cx={CORE_AGRI_SHOP_DEF.x} cy={CORE_AGRI_SHOP_DEF.z} r={7.5 * dotScale} fill="#84cc16" stroke="#ffffff" strokeWidth={2 * dotScale} />
          <rect
            x={CORE_WAREHOUSE_DEF.x - 8 * dotScale}
            y={CORE_WAREHOUSE_DEF.z - 8 * dotScale}
            width={16 * dotScale}
            height={16 * dotScale}
            rx={3 * dotScale}
            fill="#f59e0b"
            stroke="#ffffff"
            strokeWidth={2 * dotScale}
          />
          {visibleWarehouses.map((wh) => (
            <rect
              key={`wh-${wh.id}`}
              x={wh.x - 7.5 * dotScale}
              y={wh.z - 7.5 * dotScale}
              width={15 * dotScale}
              height={15 * dotScale}
              rx={3 * dotScale}
              fill="#f59e0b"
              stroke="#ffffff"
              strokeWidth={1.8 * dotScale}
            />
          ))}
          {visibleAgriShops.map((ag) => (
            <circle
              key={`ag-${ag.id}`}
              cx={ag.x}
              cy={ag.z}
              r={7 * dotScale}
              fill="#84cc16"
              stroke="#ffffff"
              strokeWidth={1.8 * dotScale}
            />
          ))}
          <g transform="translate(73, 81)">
            <circle r={12.5 * dotScale} fill="#a855f7" stroke="#fde047" strokeWidth={2.6 * dotScale} />
            <text y={25 * textScale} textAnchor="middle" fill="#e9d5ff" fontSize={15 * textScale} fontWeight="bold">
              WAHANA
            </text>
          </g>
          <g transform="translate(21.5, 72)">
            <rect
              x={-11 * dotScale}
              y={-7.5 * dotScale}
              width={22 * dotScale}
              height={15 * dotScale}
              rx={4 * dotScale}
              fill="#f97316"
              stroke="#fef08a"
              strokeWidth={2.4 * dotScale}
            />
            <text y={23 * textScale} textAnchor="middle" fill="#fed7aa" fontSize={13.5 * textScale} fontWeight="bold">
              SKATEPARK
            </text>
          </g>

          {/* Extra Shop Labels when zoomed in */}
          {zoom >= 1.35 && (
            <g fill="#f8fafc" fontSize={12 * textScale} fontWeight="bold" textAnchor="middle" opacity={0.94}>
              <text x={18} y={-48 - 12 * dotScale}>Showroom</text>
              <text x={-22} y={48 + 16 * dotScale}>Bengkel</text>
              <text x={-48} y={22 + 16 * dotScale}>SPBU</text>
              <text x={-82} y={-18 - 12 * dotScale}>Minimarket</text>
              <text x={CORE_AGRI_SHOP_DEF.x} y={CORE_AGRI_SHOP_DEF.z - 12 * dotScale}>Toko Pupuk</text>
              <text x={CORE_WAREHOUSE_DEF.x} y={CORE_WAREHOUSE_DEF.z + 18 * dotScale}>Gudang Tani</text>
              <text x={17} y={86 + 16 * dotScale}>Ice Cream</text>
              <text x={-17} y={86 + 16 * dotScale}>Kafe Roti</text>
              <text x={56} y={-20 - 12 * dotScale}>Bakso</text>
              <text x={58} y={52 + 16 * dotScale}>Toko Ikan</text>
              <text x={-62} y={90 + 16 * dotScale}>Toko Ikan</text>
            </g>
          )}

          {/* Bus Terminals & Halte Bus Markers (capped precision dots!) */}
          {allBusStops.map((stop) => (
            <g key={stop.id} transform={`translate(${stop.x}, ${stop.z})`}>
              {stop.isTerminal ? (
                <>
                  <rect
                    x={-9.5 * dotScale}
                    y={-9.5 * dotScale}
                    width={19 * dotScale}
                    height={19 * dotScale}
                    rx={4 * dotScale}
                    fill="#0ea5e9"
                    stroke="#facc15"
                    strokeWidth={2.5 * dotScale}
                  />
                  <text y={-14 * textScale} textAnchor="middle" fill="#7dd3fc" fontSize={14 * textScale} fontWeight="bold">
                    [{stop.cityCode}] BUS
                  </text>
                </>
              ) : (
                <circle r={6.5 * dotScale} fill="#22d3ee" stroke="#0f172a" strokeWidth={2 * dotScale} />
              )}
            </g>
          ))}

          {/* Online Multiplayer Players */}
          {onlinePlayers
            .filter((p) => p.worldMode === 'adventure_city')
            .map((p) => (
              <g key={p.uid} transform={`translate(${p.x}, ${p.z})`}>
                <circle r={8.5 * dotScale} fill="#22c55e" stroke="#ffffff" strokeWidth={2.2 * dotScale} />
                <text
                  y={-14 * textScale}
                  textAnchor="middle"
                  fill="#bbf7d0"
                  fontSize={14 * textScale}
                  fontWeight="bold"
                >
                  {p.displayName}
                </text>
              </g>
            ))}

          {/* Courier Job Pin */}
          {courierTarget && (
            <circle cx={courierTarget.x} cy={courierTarget.z} r={12 * dotScale} fill="#10b981" stroke="#ffffff" strokeWidth={2.8 * dotScale} />
          )}

          {/* Active Mission Target */}
          {missionTarget && (
            <circle cx={missionTarget.x} cy={missionTarget.z} r={11 * dotScale} fill="#fbbf24" stroke="#ffffff" strokeWidth={2.8 * dotScale} />
          )}

          {/* Active Guided Route Line or Selected Destination Preview Line (Road-Following Shortest Path) */}
          {previewTarget && (
            <g>
              {routePointsStr && (
                <>
                  {/* Soft glow route polyline following roads */}
                  <polyline
                    points={routePointsStr}
                    fill="none"
                    stroke={activeNavTarget && previewTarget.id === activeNavTarget.id ? '#06b6d4' : '#f59e0b'}
                    strokeWidth={14 * uiScale}
                    strokeOpacity={0.3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Crisp dashed road-following navigation polyline */}
                  <polyline
                    points={routePointsStr}
                    fill="none"
                    stroke={activeNavTarget && previewTarget.id === activeNavTarget.id ? '#38bdf8' : '#fbbf24'}
                    strokeWidth={6 * uiScale}
                    strokeDasharray={`${16 * uiScale} ${10 * uiScale}`}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              )}
              {/* Directional chevrons along route */}
              {routeChevrons.map((ch, idx) => (
                <g key={idx} transform={`translate(${ch.x}, ${ch.z}) rotate(${ch.angle})`}>
                  <polyline
                    points={`${-7 * uiScale},${-7 * uiScale} ${5 * uiScale},0 ${-7 * uiScale},${7 * uiScale}`}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth={3.2 * uiScale}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              ))}
              {/* Target outer beacon ring */}
              <circle
                cx={previewTarget.x}
                cy={previewTarget.z}
                r={20 * dotScale}
                fill="none"
                stroke={activeNavTarget && previewTarget.id === activeNavTarget.id ? '#38bdf8' : '#fbbf24'}
                strokeWidth={3.5 * dotScale}
                strokeDasharray={`${7 * dotScale} ${5 * dotScale}`}
              />
              <circle
                cx={previewTarget.x}
                cy={previewTarget.z}
                r={9.5 * dotScale}
                fill={previewTarget.color}
                stroke="#ffffff"
                strokeWidth={2.8 * dotScale}
              />
              <text
                x={previewTarget.x}
                y={previewTarget.z - 28 * textScale}
                textAnchor="middle"
                fill="#fef08a"
                fontSize={19 * textScale}
                fontWeight="bold"
                stroke="#090d16"
                strokeWidth={4 * textScale}
                paintOrder="stroke"
              >
                {previewTarget.name}
              </text>
            </g>
          )}

          {/* Player Directional Marker */}
          <g transform={`translate(${px}, ${pz}) rotate(${headingDeg})`}>
            <circle r={16 * dotScale} fill="#38bdf8" fillOpacity={0.22} />
            <polygon
              points={`0,${-16 * dotScale} ${11 * dotScale},${11 * dotScale} 0,${5 * dotScale} ${-11 * dotScale},${11 * dotScale}`}
              fill="#38bdf8"
              stroke="#090d16"
              strokeWidth={2.8 * dotScale}
            />
          </g>
        </svg>

        {/* Top-Left Floating Search & Location Directory */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          className="fixed top-3 left-3 z-20 w-[calc(100vw-88px)] sm:w-96 flex flex-col gap-2 pointer-events-auto"
        >
          <div className="bg-[#0b1322]/95 border border-white/15 rounded-2xl p-2.5 shadow-2xl backdrop-blur-md space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder={t(
                    'Cari tujuan: kota, pantai, sakura, danau, toko, stasiun...',
                    'Search destination: city, beach, sakura, lake, shop, station...'
                  )}
                  className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSearchOpen((prev) => !prev)}
                className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-[11px] font-semibold text-slate-200 cursor-pointer shrink-0"
              >
                {searchOpen ? t('Tutup', 'Hide') : t('Daftar', 'Places')}
              </button>
            </div>

            {searchOpen && (
              <div className="space-y-2 pt-0.5">
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ['all', t('Semua', 'All')],
                      ['landmark', t('Wisata', 'Parks')],
                      ['transit', t('Stasiun/Bus', 'Transit')],
                      ['shop', t('Toko', 'Shops')],
                      ['city', t('Kota', 'Cities')],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCategoryFilter(key)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                        categoryFilter === key
                          ? 'bg-cyan-400 text-slate-950'
                          : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="max-h-56 overflow-y-auto space-y-1 pr-0.5">
                  {filteredPlaces.length === 0 ? (
                    <div className="text-center text-xs text-slate-400 py-3">
                      {t('Lokasi tidak ditemukan.', 'No matching location found.')}
                    </div>
                  ) : (
                    filteredPlaces.slice(0, 18).map((place) => {
                      const isSel = selectedPlace?.id === place.id;
                      const isGuided = activeNavTarget?.id === place.id;
                      return (
                        <button
                          key={place.id}
                          type="button"
                          onClick={() =>
                            selectPlaceAndFocus({
                              id: place.id,
                              name: place.name,
                              subtitle: place.subtitle,
                              x: place.x,
                              z: place.z,
                              color: place.color,
                            })
                          }
                          className={`w-full px-2.5 py-2 rounded-xl border text-left flex items-center justify-between gap-2 text-xs transition cursor-pointer ${
                            isSel
                              ? 'bg-cyan-500/20 border-cyan-400 text-white'
                              : 'bg-slate-900/80 border-white/10 text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: place.color }}
                            />
                            <div className="min-w-0">
                              <div className="font-semibold truncate flex items-center gap-1.5">
                                <span className="truncate">{place.name}</span>
                                {isGuided && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-cyan-400/25 text-cyan-200 font-bold shrink-0">
                                    GPS
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">{place.subtitle}</div>
                            </div>
                          </div>
                          <span className="font-mono-num text-[10px] text-cyan-300 shrink-0">
                            {Math.round(place.dist)}m {getCompassDir(place.x - px, place.z - pz)}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0b1322]/90 border border-white/10 text-[11px] text-slate-300 w-fit shadow-lg">
            {busTransportMode ? (
              <Bus className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            ) : (
              <MapPin className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            )}
            <span>
              {busTransportMode
                ? t(
                    'Peta Dunia Bus: klik kota jauh mana saja, metropolis, atau dataran tinggi untuk berangkat cepat',
                    'Bus World Map: tap any distant city, metropolis, or highland to travel fast'
                  )
                : t(
                    'Klik lokasi di peta atau cari untuk mulai navigasi · Seret untuk geser',
                    'Click any spot or search to navigate · Drag to pan'
                  )}
            </span>
          </div>
        </div>

        {/* Top-Right Floating Controls: Missions/Jobs Drawer (or Bus List Switch) & Close Full-Screen Map */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          className="fixed top-3 right-3 z-20 flex items-center gap-2"
        >
          {busTransportMode ? (
            onSwitchToBusList && (
              <button
                type="button"
                onClick={onSwitchToBusList}
                className="px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 shadow-xl cursor-pointer transition bg-[#0b1322]/95 text-cyan-200 border-cyan-400/40 hover:bg-slate-800"
              >
                <List className="w-4 h-4 text-cyan-400" />
                <span>{t('Daftar Halte', 'Stop List')}</span>
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={() => setShowMissionsDrawer((prev) => !prev)}
              className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 shadow-xl cursor-pointer transition ${
                showMissionsDrawer
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-[#0b1322]/95 text-slate-100 border-white/15 hover:bg-slate-800'
              }`}
            >
              <ListChecks className="w-4 h-4" />
              <span className="hidden sm:inline">{t('Misi & Kurir', 'Quests & Jobs')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            title={t('Tutup Peta', 'Close Map')}
            className="p-2.5 rounded-xl bg-rose-500/90 hover:bg-rose-400 border border-rose-300/50 text-white shadow-xl cursor-pointer transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Optional Collapsible Right Drawer: Courier/Missions Toggles & Quest List */}
        {!busTransportMode && showMissionsDrawer && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className="fixed top-16 right-3 z-20 w-80 max-w-[calc(100vw-24px)] max-h-[65vh] overflow-y-auto bg-[#0b1322]/95 border border-white/15 rounded-2xl p-3.5 shadow-2xl backdrop-blur-md space-y-3"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-bold text-white">{t('Job Kurir / Driver', 'Courier / Driver Job')}</div>
                    <div className="text-[10px] text-slate-400">{t('Aktifkan order antar & jemput', 'Enable delivery & pickup orders')}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleCourierJob}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer ${
                    hud.courierJobActive ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {hud.courierJobActive ? t('Aktif', 'ON') : t('Off', 'OFF')}
                </button>
              </div>

              <div className="border-t border-white/10 pt-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Target className="w-4 h-4 text-amber-400 shrink-0" />
                  <div>
                    <div className="font-bold text-white">{t('Mode Misi Petualangan', 'Adventure Quests')}</div>
                    <div className="text-[10px] text-slate-400">{t('Matikan untuk eksplorasi bebas', 'Turn off for free roam')}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleMissions}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer ${
                    hud.missionsActive ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {hud.missionsActive ? t('Aktif', 'ON') : t('Off', 'OFF')}
                </button>
              </div>
            </div>

            <div className="border-t border-white/10 pt-2.5 space-y-1.5">
              {hud.missions.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    if (m.targetPos) {
                      selectPlaceAndFocus({
                        id: `mission_${m.id}`,
                        name: m.title,
                        subtitle: m.description,
                        x: m.targetPos.x,
                        z: m.targetPos.z,
                        color: '#fbbf24',
                      });
                    }
                  }}
                  className={`w-full text-left p-2.5 rounded-xl border text-xs transition cursor-pointer ${
                    !hud.missionsActive
                      ? 'bg-[#090d16]/50 border-white/5 text-slate-500'
                      : m.completed
                      ? 'bg-emerald-950/30 border-emerald-500/30 text-slate-300'
                      : 'bg-[#090d16] border-white/10 hover:border-amber-400/50 text-white'
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold gap-2">
                    <span className="truncate">{m.title}</span>
                    <span className="font-mono-num text-emerald-400 shrink-0">
                      {m.completed ? '✓' : `+${m.reward}$T`}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{m.description}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Bottom-Right Floating Zoom In / Zoom Out / Recenter Controls */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          className="fixed bottom-4 right-3 z-20 flex flex-col items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => handleZoomBy(1.35)}
            title={t('Perbesar (Zoom In)', 'Zoom In')}
            className="w-11 h-11 rounded-xl bg-[#0b1322]/95 hover:bg-slate-800 border border-white/20 text-white flex items-center justify-center shadow-xl cursor-pointer transition"
          >
            <Plus className="w-5 h-5" />
          </button>
          <div className="px-2 py-1 rounded-lg bg-[#0b1322]/90 border border-white/15 text-[10px] font-mono-num font-bold text-cyan-300 shadow">
            {Math.round(zoom * 100)}%
          </div>
          <button
            type="button"
            onClick={() => handleZoomBy(1 / 1.35)}
            title={t('Perkecil (Zoom Out)', 'Zoom Out')}
            className="w-11 h-11 rounded-xl bg-[#0b1322]/95 hover:bg-slate-800 border border-white/20 text-white flex items-center justify-center shadow-xl cursor-pointer transition"
          >
            <Minus className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setPanCenter({ x: px, z: pz });
              if (zoom < 0.8) setZoom(1.0);
            }}
            title={t('Kembali ke Posisi Saya', 'Center on My Location')}
            className="w-11 h-11 mt-1 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-300 flex items-center justify-center shadow-xl cursor-pointer transition"
          >
            <Crosshair className="w-5 h-5" />
          </button>
        </div>

        {/* Bottom-Left Compact Legend & Player Coordinates */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="hidden md:flex fixed bottom-4 left-3 z-20 flex-col gap-1.5 px-3 py-2 rounded-xl bg-[#0b1322]/90 border border-white/15 text-[11px] text-slate-300 shadow-xl"
        >
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong className="text-cyan-300">[{hud.currentCityCode}]</strong> {hud.currentCityName} ({Math.round(px)}, {Math.round(pz)})
            </span>
          </div>
          <div className="flex items-center gap-3 text-[10px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#153123] border border-emerald-400/50" />
              {t('Dataran Rendah', 'Lowland')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#7c5627] border border-amber-400/70" />
              {t('Dataran Tinggi', 'Highland')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#cbd5e1] border border-slate-400" />
              {t('Salju', 'Snow')}
            </span>
          </div>
        </div>

        {/* Bottom-Center Floating Destination Selection & "Mulai Pandu" Action Bar */}
        {previewTarget && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[calc(100vw-88px)] sm:w-auto sm:min-w-[380px] max-w-lg bg-[#0b1322]/95 border border-cyan-400/40 rounded-2xl p-3.5 shadow-2xl backdrop-blur-md"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-3.5 h-3.5 rounded-full shrink-0 ring-2 ring-white/40"
                  style={{ backgroundColor: previewTarget.color }}
                />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate flex items-center gap-2">
                    <span className="truncate">{previewTarget.name}</span>
                    {isSelectedAlreadyGuided && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/25 text-cyan-300 border border-cyan-400/40 font-bold shrink-0">
                        {t('Sedang Dipandu', 'Guiding')}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {previewTarget.subtitle} ·{' '}
                    <span className="font-mono-num text-cyan-300 font-semibold">
                      {Math.round(liveRoadRoute?.totalDistance ?? Math.hypot(previewTarget.x - px, previewTarget.z - pz))}m{' '}
                      {liveRoadRoute?.isRoadRouted ? t('(rute jalan)', '(road route)') : getCompassDir(previewTarget.x - px, previewTarget.z - pz)}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlace(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                title={t('Tutup Info', 'Clear Selection')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2">
              {busTransportMode ? (
                (() => {
                  const canAffordBus = hud.money >= TRANSIT_FARES.bus;
                  const directDist = Math.round(Math.hypot(previewTarget.x - px, previewTarget.z - pz));
                  const distLabel =
                    directDist >= 1000 ? `${(directDist / 1000).toFixed(1)} km` : `${directDist}m`;
                  return (
                    <button
                      type="button"
                      onClick={() => resolvedBusTarget && onBusDepart?.(resolvedBusTarget)}
                      className={`flex-1 py-2.5 px-4 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg transition cursor-pointer ${
                        canAffordBus
                          ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
                          : 'bg-slate-800 text-slate-400 border border-red-500/40'
                      }`}
                    >
                      <Bus className="w-4 h-4" />
                      <span>
                        {canAffordBus
                          ? t(
                              `Berangkat Bus ke Sini (${distLabel} · ${TRANSIT_FARES.bus}$T)`,
                              `Depart by Bus (${distLabel} · ${TRANSIT_FARES.bus}$T)`
                            )
                          : t(
                              `Saldo Kurang (Tarif ${TRANSIT_FARES.bus}$T)`,
                              `Insufficient Funds (${TRANSIT_FARES.bus}$T)`
                            )}
                      </span>
                    </button>
                  );
                })()
              ) : (
                <>
                  {!isSelectedAlreadyGuided ? (
                    <button
                      type="button"
                      onClick={() => onStartNavigation(previewTarget)}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg transition cursor-pointer"
                    >
                      <Navigation className="w-4 h-4" />
                      <span>{t('Mulai Pandu', 'Start Guidance')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onClose}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg transition cursor-pointer"
                    >
                      <Navigation className="w-4 h-4" />
                      <span>{t('Lanjutkan Perjalanan', 'Continue Journey')}</span>
                    </button>
                  )}

                  {activeNavTarget && (
                    <button
                      type="button"
                      onClick={onStopNavigation}
                      className="py-2.5 px-3.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>{t('Hentikan Pandu', 'Stop')}</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
