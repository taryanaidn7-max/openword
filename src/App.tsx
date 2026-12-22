import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Car,
  Compass,
  Fish,
  Fuel,
  Gamepad2,
  Map as MapIcon,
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
  EyeOff,
  Bus,
  MapPin,
  Navigation,
  CloudRain,
  Snowflake,
  Globe,
  Menu,
  LogIn,
  Landmark,
  Home,
  Rocket,
  Shield,
  Clock,
  Users,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type { GameEngine } from './game/GameEngine';
import {
  attachLiveStartToRoute,
  computeShortestRoadRoute,
  findPolylineMinimapExit,
  sampleChevronsAlongPolyline,
} from './game/RoadRouter';
const CharacterCreatorStudio = lazy(() => import('./components/CharacterCreatorStudio'));
const OnboardingTutorialCard = lazy(() =>
  import('./components/ProfileAndPortalModals').then((m) => ({ default: m.OnboardingTutorialCard }))
);
const ProfileBankModal = lazy(() =>
  import('./components/ProfileAndPortalModals').then((m) => ({ default: m.ProfileBankModal }))
);
const TunnelPortalModal = lazy(() =>
  import('./components/ProfileAndPortalModals').then((m) => ({ default: m.TunnelPortalModal }))
);
const PersonalCityBuilderDrawer = lazy(() =>
  import('./components/PersonalCityBuilderDrawer').then((m) => ({ default: m.PersonalCityBuilderDrawer }))
);
const IncomingJobOfferBanner = lazy(() =>
  import('./components/JobsAndPropertyModals').then((m) => ({ default: m.IncomingJobOfferBanner }))
);
const JobsAndQuestsModal = lazy(() =>
  import('./components/JobsAndPropertyModals').then((m) => ({ default: m.JobsAndQuestsModal }))
);
const PropertyPortfolioModal = lazy(() =>
  import('./components/JobsAndPropertyModals').then((m) => ({ default: m.PropertyPortfolioModal }))
);
const ServiceTaskOverlay = lazy(() =>
  import('./components/JobsAndPropertyModals').then((m) => ({ default: m.ServiceTaskOverlay }))
);
import {
  MultiplayerOverlay,
  VisitNotificationBanner,
} from './components/MultiplayerOverlay';
import { authManager } from './systems/AuthManager';
import {
  playerManager,
  resolvePlayerDisplayName,
  validateUsernameInput,
} from './systems/PlayerManager';
import { cityPortalManager, createOfflineDemoCity } from './systems/CityPortalManager';
import { multiplayerManager } from './systems/MultiplayerManager';
import { soundSystem } from './game/SoundSystem';
import { WorldMapModal, type MapNavTarget } from './components/WorldMapModal';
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
  getEastRiverCenterZ,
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
} from './game/ChunkManager';
import {
  AppLanguage,
  CityAccessMode,
  CityVisitRequest,
  FISH_CATALOG,
  FISH_SIZE_TIERS,
  GameHUDState,
  PersonalCityMeta,
  RemotePlayerState,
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
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const topMenuScrollRef = useRef<HTMLDivElement | null>(null);
  const [topMenuScroll, setTopMenuScroll] = useState({ canUp: false, canDown: false });
  const [mpOpen, setMpOpen] = useState(false);
  const [settingsState, setSettingsState] = useState(() => loadGameData().settings);
  const [selectedBusDestId, setSelectedBusDestId] = useState<string>(CORE_BUS_DESTINATIONS[0].id);
  const [busTransportView, setBusTransportView] = useState<'list' | 'map'>('list');
  const [mapFocusPlace, setMapFocusPlace] = useState<MapNavTarget | null>(null);
  const [activeNavTarget, setActiveNavTarget] = useState<MapNavTarget | null>(null);

  // Firebase Auth, Cloud Profile & Personal City Portal State
  const [authUser, setAuthUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isReturningPlayer, setIsReturningPlayer] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState('Offline');
  const [ownCity, setOwnCity] = useState<PersonalCityMeta | null>(() =>
    createOfflineDemoCity()
  );
  const [otherCities, setOtherCities] = useState<PersonalCityMeta[]>([]);
  const [portalLoading, setPortalLoading] = useState(false);

  // Real-Time Multiplayer & Visit Confirmation State
  const [onlinePlayers, setOnlinePlayers] = useState<RemotePlayerState[]>([]);
  const [incomingVisitRequests, setIncomingVisitRequests] = useState<CityVisitRequest[]>([]);
  const [activeVisitRequest, setActiveVisitRequest] = useState<CityVisitRequest | null>(null);
  const [visitBusy, setVisitBusy] = useState(false);
  const [visitResponseBusyId, setVisitResponseBusyId] = useState<string | null>(null);
  const visitWatchUnsubRef = useRef<(() => void) | null>(null);
  const prevIncomingReqIdsRef = useRef<Set<string>>(new Set());
  const hasAutoStartedRef = useRef(false);

  const language: AppLanguage = hud?.language ?? settingsState.language ?? 'id';
  const isEn = language === 'en';
  const t = (idText: string, enText: string) => (isEn ? enText : idText);

  const cameraModeLabel =
    hud?.cameraMode === 'far_chase'
      ? t('Jauh', 'Far')
      : hud?.cameraMode === 'hood'
      ? t('Kap', 'Hood')
      : t('Dekat', 'Near');

  const handleLanguageChange = (nextLang: AppLanguage) => {
    setSettingsState((prev) => ({ ...prev, language: nextLang }));
    engineRef.current?.updateSettings({ language: nextLang });
  };

  // Fullscreen display mode toggle (supports standard & WebKit prefixes + safe iframe fallback)
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const syncFullscreen = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
      window.setTimeout(() => window.dispatchEvent(new Event('resize')), 60);
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  const handleToggleFullscreen = async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const activeEl = doc.fullscreenElement || doc.webkitFullscreenElement;
    try {
      if (activeEl) {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
        setIsFullscreen(false);
      } else {
        if (rootEl.requestFullscreen) {
          await rootEl.requestFullscreen({ navigationUI: 'hide' });
        } else if (rootEl.webkitRequestFullscreen) {
          await rootEl.webkitRequestFullscreen();
        }
        setIsFullscreen(true);
      }
    } catch {
      // Fallback safely when host iframe blocks native Fullscreen API
      setIsFullscreen((prev) => !prev);
    }
    window.setTimeout(() => window.dispatchEvent(new Event('resize')), 80);
  };

  // Unique overhead character username editor state
  const [usernameDraft, setUsernameDraft] = useState<string>(() =>
    resolvePlayerDisplayName(loadGameData().settings?.username, null)
  );
  const [usernameSaving, setUsernameSaving] = useState(false);
  const [usernameFeedback, setUsernameFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const currentOverheadUsername = resolvePlayerDisplayName(settingsState.username, authUser);

  useEffect(() => {
    if (hud?.activeModal === 'settings') {
      setUsernameDraft(resolvePlayerDisplayName(settingsState.username, authUser));
      setUsernameFeedback(null);
    }
  }, [hud?.activeModal, settingsState.username, authUser?.uid, authUser?.displayName]);

  const handleSaveUsername = async () => {
    if (usernameSaving) return;
    const precheck = validateUsernameInput(usernameDraft);
    const mapReasonToText = (
      reason?:
        | 'too_short'
        | 'too_long'
        | 'invalid_chars'
        | 'key_too_short'
        | 'taken'
        | 'server_error'
    ) => {
      switch (reason) {
        case 'too_short':
          return t('Minimal 3 karakter.', 'Minimum 3 characters.');
        case 'too_long':
          return t('Maksimal 24 karakter.', 'Maximum 24 characters.');
        case 'invalid_chars':
          return t(
            'Hanya boleh huruf, angka, spasi, _ atau -.',
            'Only letters, numbers, spaces, _ or - are allowed.'
          );
        case 'key_too_short':
          return t(
            'Minimal harus berisi 3 huruf atau angka.',
            'Must contain at least 3 letters or numbers.'
          );
        case 'taken':
          return t(
            'Username ini sudah dipakai pemain lain di server. Pilih nama lain!',
            'This username is already taken by another player. Please choose another!'
          );
        default:
          return t(
            'Gagal memverifikasi username di server. Coba lagi.',
            'Failed to verify username on server. Please try again.'
          );
      }
    };

    if (!precheck.valid) {
      setUsernameFeedback({ type: 'error', text: mapReasonToText(precheck.errorCode) });
      return;
    }

    setUsernameSaving(true);
    setUsernameFeedback(null);
    try {
      const res = await playerManager.claimAndUpdateUsername(
        authUser,
        precheck.clean,
        onlinePlayers.map((p) => ({ uid: p.uid, displayName: p.displayName }))
      );

      if (!res.ok || !res.displayName) {
        setUsernameFeedback({ type: 'error', text: mapReasonToText(res.reason) });
        return;
      }

      const finalName = res.displayName;
      setSettingsState((prev) => ({ ...prev, username: finalName }));
      setUsernameDraft(finalName);
      engineRef.current?.updateSettings({ username: finalName });
      if (authUser && engineRef.current) {
        engineRef.current.setLocalPlayerIdentity(authUser.uid, finalName);
        const snap = engineRef.current.getLocalPresenceSnapshot();
        void multiplayerManager.publishPresence(authUser, { ...snap, displayName: finalName }, { force: true });
      }
      if (authUser && ownCity) {
        const updatedCity = { ...ownCity, ownerName: finalName };
        setOwnCity(updatedCity);
        void cityPortalManager.syncOwnCityDirectory(authUser, updatedCity);
      }
      soundSystem.playWakeUpChime();
      setUsernameFeedback({
        type: res.syncedToServer ? 'success' : 'info',
        text: res.syncedToServer
          ? t(
              `Username "${finalName}" tersimpan & terdaftar unik di server!`,
              `Username "${finalName}" saved & uniquely reserved on server!`
            )
          : t(
              `Username "${finalName}" diterapkan (masuk akun untuk kunci unik di server).`,
              `Username "${finalName}" applied (sign in to lock it uniquely on server).`
            ),
      });
    } finally {
      setUsernameSaving(false);
    }
  };

  // Disable browser right-click context menu across the entire app
  useEffect(() => {
    const preventContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    window.addEventListener('contextmenu', preventContextMenu);
    return () => {
      window.removeEventListener('contextmenu', preventContextMenu);
    };
  }, []);

  const syncTopMenuScroll = () => {
    const el = topMenuScrollRef.current;
    if (!el) {
      setTopMenuScroll({ canUp: false, canDown: false });
      return;
    }
    const canUp = el.scrollTop > 4;
    const canDown = el.scrollTop + el.clientHeight < el.scrollHeight - 4;
    setTopMenuScroll((prev) =>
      prev.canUp === canUp && prev.canDown === canDown ? prev : { canUp, canDown }
    );
  };

  useEffect(() => {
    if (!topMenuOpen) return;
    const raf = window.requestAnimationFrame(syncTopMenuScroll);
    const onResize = () => window.requestAnimationFrame(syncTopMenuScroll);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [topMenuOpen, hud?.started, hud?.paused, hud?.worldMode, hud?.staminaBonusClaimed]);

  const handleStartNavigation = (target: MapNavTarget) => {
    setActiveNavTarget(target);
    setMapFocusPlace(target);
    soundSystem.playBikeBell();
    engineRef.current?.toggleModal('none');
    engineRef.current?.showNotification(
      t(
        `Mulai pandu menuju ${target.name} — ikuti garis navigasi di peta kanan atas!`,
        `Guidance started to ${target.name} — follow the route line on the top-right minimap!`
      )
    );
  };

  const handleStopNavigation = () => {
    setActiveNavTarget(null);
    engineRef.current?.showNotification(t('Panduan navigasi dihentikan.', 'Navigation guidance stopped.'));
  };

  // Auto-sync GPS navigation with active job stages (pickup -> dropoff) and clear on completion
  useEffect(() => {
    if (!activeNavTarget || !hud) return;

    if (activeNavTarget.id.startsWith('job_active:')) {
      const trackedJobId = activeNavTarget.id.slice('job_active:'.length);
      const job = hud.activeCourierJob;
      if (!job || job.id !== trackedJobId) {
        setActiveNavTarget(null);
        return;
      }
      const isService = job.jobKind === 'clean_house' || job.jobKind === 'repair_house';
      const wantPos = isService || !job.pickedUp ? job.pickupPos : job.dropoffPos;
      const wantName = isService || !job.pickedUp ? job.pickupLabel : job.dropoffLabel;
      if (
        Math.abs(activeNavTarget.x - wantPos.x) > 0.5 ||
        Math.abs(activeNavTarget.z - wantPos.z) > 0.5 ||
        activeNavTarget.name !== wantName
      ) {
        setActiveNavTarget({
          ...activeNavTarget,
          name: wantName,
          x: wantPos.x,
          z: wantPos.z,
        });
      }
      return;
    }

    if (activeNavTarget.id.startsWith('rush_active:')) {
      const trackedRushId = activeNavTarget.id.slice('rush_active:'.length);
      if (!hud.timedRushMission || hud.timedRushMission.id !== trackedRushId || hud.timedRushMission.status !== 'active') {
        setActiveNavTarget(null);
      }
      return;
    }

    if (activeNavTarget.id.startsWith('mission:')) {
      const trackedMissionId = activeNavTarget.id.slice('mission:'.length);
      const m = hud.missions.find((item) => item.id === trackedMissionId);
      if (!m || m.completed) {
        setActiveNavTarget(null);
      }
      return;
    }

    // Standard map landmark target: auto-complete GPS guidance upon arrival
    const dist = Math.hypot(hud.playerPos.x - activeNavTarget.x, hud.playerPos.z - activeNavTarget.z);
    if (dist <= 18) {
      soundSystem.playWakeUpChime();
      engineRef.current?.showNotification(
        t(`Kamu telah tiba di ${activeNavTarget.name}!`, `You arrived at ${activeNavTarget.name}!`)
      );
      setActiveNavTarget(null);
    }
  }, [
    activeNavTarget,
    hud?.playerPos.x,
    hud?.playerPos.z,
    hud?.activeCourierJob?.id,
    hud?.activeCourierJob?.pickedUp,
    hud?.timedRushMission?.id,
    hud?.timedRushMission?.status,
    hud?.missions,
  ]);

  // Cached shortest road-following A* route for active top-right minimap guidance ("Mulai Pandu")
  const navStartBucketX = Math.round((hud?.playerPos.x ?? 0) / 6);
  const navStartBucketZ = Math.round((hud?.playerPos.z ?? 0) / 6);
  const baseActiveNavRoute = useMemo(() => {
    if (!activeNavTarget || !hud || hud.worldMode !== 'adventure_city') return null;
    return computeShortestRoadRoute(hud.playerPos.x, hud.playerPos.z, activeNavTarget.x, activeNavTarget.z);
  }, [
    activeNavTarget?.id,
    activeNavTarget?.x,
    activeNavTarget?.z,
    hud?.worldMode,
    navStartBucketX,
    navStartBucketZ,
  ]);

  // Virtual Joystick state for mobile/touch
  const joystickRef = useRef<HTMLDivElement | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyPointerId = useRef<number | null>(null);

  // Camera Drag rotation on viewport
  const camPointerId = useRef<number | null>(null);
  const lastCamPos = useRef({ x: 0, y: 0 });

  const [engineBootError, setEngineBootError] = useState<string | null>(null);
  const [engineReady, setEngineReady] = useState(false);
  const [profileSyncedUid, setProfileSyncedUid] = useState<string | null>(null);
  const [mpSyncError, setMpSyncError] = useState<string | null>(null);

  useEffect(() => {
    if (!canvasMountRef.current) return;
    let disposed = false;
    let engine: GameEngine | null = null;

    const loadAndStartEngine = async () => {
      const delays = [1500, 3000, 5000];
      let EngineCtor: typeof GameEngine | null = null;
      let lastErr: unknown;

      for (let attempt = 0; attempt <= delays.length; attempt++) {
        try {
          const mod =
            attempt === 0 || !import.meta.env.DEV
              ? await import('./game/GameEngine')
              : await import(/* @vite-ignore */ `/src/game/GameEngine.ts?retry=${attempt}&t=${Date.now()}`);
          EngineCtor = mod.GameEngine;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt < delays.length) {
            await new Promise((resolve) => window.setTimeout(resolve, delays[attempt]));
            if (disposed) return;
          }
        }
      }

      if (disposed) return;
      if (!EngineCtor || !canvasMountRef.current) {
        setEngineBootError(
          lastErr instanceof Error ? lastErr.message : 'Gagal memuat modul dunia 3D.'
        );
        return;
      }

      try {
        engine = new EngineCtor(canvasMountRef.current, (newState) => {
          setHud(newState);
        });
        engineRef.current = engine;
        setEngineReady(true);
      } catch (err) {
        console.error('GameEngine initialization failed:', err);
        setEngineBootError(
          err instanceof Error ? err.message : 'Gagal menginisialisasi engine 3D.'
        );
      }
    };

    void loadAndStartEngine();

    return () => {
      disposed = true;
      setEngineReady(false);
      engine?.setCloudSaveCallback(null);
      engine?.setPresenceTickCallback(null);
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  // Subscribe to Firebase Auth state changes immediately
  useEffect(() => {
    const unsub = authManager.subscribe((snap) => {
      setAuthUser(snap.user);
      setAuthReady(snap.ready);
      setAuthBusy(snap.signingIn);
      setAuthError(snap.error);
    });
    return () => {
      unsub();
    };
  }, []);

  // Hydrate Cloud Profile + Personal City ONLY once BOTH Firebase Auth and GameEngine are ready
  useEffect(() => {
    if (!engineReady || !authReady || !engineRef.current) return;
    let cancelled = false;
    const user = authUser;

    engineRef.current.setAuthState(Boolean(user), user?.uid || '');

    if (!user) {
      setProfileSyncedUid(null);
      setIsReturningPlayer(false);
      setCloudSyncStatus(isEn ? 'Local Only' : 'Lokal');
      setOwnCity(createOfflineDemoCity());
      setOtherCities([]);
      engineRef.current.setVaultProtected(false);
      engineRef.current.setVaultCityMetaCallback(null);
      engineRef.current.setCloudSaveCallback(null);
      if (!hasAutoStartedRef.current) {
        hasAutoStartedRef.current = true;
        engineRef.current.startGame();
      }
      return;
    }

    const hydrateAccount = async () => {
      setCloudSyncStatus(isEn ? 'Syncing...' : 'Menyinkronkan...');
      try {
        const localSeed = engineRef.current?.getCloudSaveSnapshot() ?? loadGameData();
        const result = await playerManager.loadOrCreateCloudProfile(user, localSeed);
        if (cancelled) return;
        setProfileSyncedUid(user.uid);
        setIsReturningPlayer(result.isReturningPlayer);
        engineRef.current?.setVaultProtected(result.vaultProtected);
        engineRef.current?.applyCloudProfile(result.saveData, result.isReturningPlayer);
        if (result.saveData.settings) {
          setSettingsState(result.saveData.settings);
        }
        const hydratedDisplayName = resolvePlayerDisplayName(
          result.saveData.settings?.username,
          user
        );
        setUsernameDraft(hydratedDisplayName);
        engineRef.current?.setLocalPlayerIdentity(user.uid, hydratedDisplayName);
        if (!hasAutoStartedRef.current) {
          hasAutoStartedRef.current = true;
          engineRef.current?.startGame();
        }

        const city = await cityPortalManager.ensureOwnPersonalCity(user);
        if (cancelled) return;
        const mergedCity: PersonalCityMeta = result.vaultSnapshot?.personalCity
          ? {
              ...city,
              buildingCount: result.vaultSnapshot.personalCity.buildingCount,
              roadCount: result.vaultSnapshot.personalCity.roadCount,
              npcCount: result.vaultSnapshot.personalCity.npcCount,
              cityLevel: result.vaultSnapshot.personalCity.cityLevel,
            }
          : city;
        setOwnCity(mergedCity);
        setCloudSyncStatus(
          result.vaultProtected
            ? isEn
              ? 'Encrypted Vault'
              : 'Brankas Terenkripsi'
            : isEn
              ? 'Cloud Synced'
              : 'Tersinkron Cloud'
        );

        engineRef.current?.setVaultCityMetaCallback((metaPatch) => {
          setOwnCity((prev) => {
            if (!prev) return prev;
            const next = { ...prev, ...metaPatch };
            void cityPortalManager.syncOwnCityDirectory(user, next);
            return next;
          });
        });

        engineRef.current?.setCloudSaveCallback((saveSnap, immediate) => {
          setCloudSyncStatus(isEn ? 'Saving...' : 'Menyimpan...');
          playerManager.scheduleCloudSave(user, saveSnap, Boolean(immediate));
          window.setTimeout(() => {
            setCloudSyncStatus((prev) =>
              prev === 'Saving...' || prev === 'Menyimpan...'
                ? result.vaultProtected
                  ? isEn
                    ? 'Encrypted Vault'
                    : 'Brankas Terenkripsi'
                  : isEn
                    ? 'Cloud Synced'
                    : 'Tersinkron Cloud'
                : prev
            );
          }, 1200);
        });
      } catch (err) {
        console.error('[CloudSync] Failed to hydrate player profile:', err);
        if (!cancelled) {
          setCloudSyncStatus(isEn ? 'Sync Retry' : 'Gagal Sinkron');
          if (!hasAutoStartedRef.current) {
            hasAutoStartedRef.current = true;
            engineRef.current?.startGame();
          }
        }
      }
    };

    void hydrateAccount();

    return () => {
      cancelled = true;
    };
  }, [engineReady, authReady, authUser?.uid]);

  // Persist logged-in player's exact position to localStorage on exit/tab hide so re-entry resumes seamlessly
  useEffect(() => {
    if (!authUser) return;
    const flushLocalPos = () => {
      engineRef.current?.flushPositionToLocalStorage();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushLocalPos();
      }
    };
    window.addEventListener('pagehide', flushLocalPos);
    window.addEventListener('beforeunload', flushLocalPos);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', flushLocalPos);
      window.removeEventListener('beforeunload', flushLocalPos);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authUser?.uid]);

  // Keep 3D engine's remote players strictly synchronized with React state once engine is mounted
  useEffect(() => {
    if (engineReady && engineRef.current) {
      engineRef.current.setRemotePlayers(onlinePlayers);
    }
  }, [engineReady, onlinePlayers]);

  // Subscribe to Real-Time Online Players & Incoming City Visit Notifications
  useEffect(() => {
    if (!engineReady || !engineRef.current) return;

    if (!authUser || !authUser.emailVerified) {
      setOnlinePlayers([]);
      setIncomingVisitRequests([]);
      setMpSyncError(null);
      multiplayerManager.setSyncErrorListener(null);
      engineRef.current.setLocalPlayerUid('');
      engineRef.current.setRemotePlayers([]);
      engineRef.current.setPresenceTickCallback(null);
      return;
    }

    multiplayerManager.setSyncErrorListener((errMsg) => {
      setMpSyncError(errMsg);
    });

    const localDisplayName = resolvePlayerDisplayName(
      settingsState.username,
      authUser
    );
    engineRef.current.setLocalPlayerIdentity(authUser.uid, localDisplayName);

    let lastUiSyncMs = 0;
    let lastUiSig = '';
    const unsubOnline = multiplayerManager.subscribeOnlinePlayers(authUser, (players) => {
      engineRef.current?.setRemotePlayers(players);

      const nowMs = Date.now();
      const structuralSig = players
        .map((p) => `${p.uid}:${p.worldMode}:${p.cityId}:${p.vehicleType || ''}:${p.chatAtMs}`)
        .join('|');
      if (structuralSig !== lastUiSig || nowMs - lastUiSyncMs >= 420) {
        lastUiSig = structuralSig;
        lastUiSyncMs = nowMs;
        setOnlinePlayers(players);
      }
    });

    const unsubVisits = multiplayerManager.subscribeIncomingVisitRequests(authUser.uid, (reqs) => {
      const hasNew = reqs.some((r) => !prevIncomingReqIdsRef.current.has(r.requestId));
      prevIncomingReqIdsRef.current = new Set(reqs.map((r) => r.requestId));
      if (hasNew) {
        soundSystem.playBikeBell();
      }
      setIncomingVisitRequests(reqs);
    });

    engineRef.current.setPresenceTickCallback((snap) => {
      void multiplayerManager.publishPresence(authUser, snap);
    });

    const forcePublishNow = () => {
      const snap = engineRef.current?.getLocalPresenceSnapshot();
      if (snap) {
        void multiplayerManager.publishPresence(authUser, snap, { force: true });
      }
    };

    // Publish immediately if user profile already exists (and re-publish once profileSyncedUid confirms creation)
    forcePublishNow();

    // Keep live presence active even while idle, paused, or browsing modals (10s heartbeat)
    const heartbeatTimer = window.setInterval(() => {
      const snap = engineRef.current?.getLocalPresenceSnapshot();
      if (snap) {
        void multiplayerManager.publishPresence(authUser, snap);
      }
    }, 10_000);

    const staleTimer = window.setInterval(() => {
      setOnlinePlayers((prev) => {
        const fresh = multiplayerManager.filterFreshPlayers(prev);
        if (fresh.length !== prev.length) {
          engineRef.current?.setRemotePlayers(fresh);
          return fresh;
        }
        return prev;
      });
    }, 10_000);

    const handleVisibilityChange = () => {
      forcePublishNow();
    };
    const handleUnload = () => {
      void multiplayerManager.markOffline(authUser);
    };
    window.addEventListener('pageshow', forcePublishNow);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      window.clearInterval(heartbeatTimer);
      window.clearInterval(staleTimer);
      window.removeEventListener('pageshow', forcePublishNow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      multiplayerManager.setSyncErrorListener(null);
      unsubOnline();
      unsubVisits();
      engineRef.current?.setLocalPlayerUid('');
      engineRef.current?.setPresenceTickCallback(null);
    };
  }, [engineReady, authUser?.uid, authUser?.emailVerified]);

  // Immediately publish presence right after first-time account profile (users/{uid}) is created/loaded
  useEffect(() => {
    if (!engineReady || !authUser || !authUser.emailVerified || profileSyncedUid !== authUser.uid) return;
    const snap = engineRef.current?.getLocalPresenceSnapshot();
    if (snap) {
      void multiplayerManager.publishPresence(authUser, snap, { force: true });
    }
  }, [engineReady, authUser?.uid, authUser?.emailVerified, profileSyncedUid]);

  useEffect(() => {
    return () => {
      visitWatchUnsubRef.current?.();
    };
  }, []);

  const refreshPortalDestinations = async (userOverride?: FirebaseUser | null) => {
    const activeUser = userOverride !== undefined ? userOverride : authUser;
    if (!activeUser) {
      setOwnCity(createOfflineDemoCity());
      setOtherCities([]);
      return;
    }
    setPortalLoading(true);
    try {
      const { ownCity: own, visitableCities } = await cityPortalManager.listPermittedDestinations(activeUser);
      setOwnCity(own);
      setOtherCities(visitableCities);
    } catch (err) {
      console.error('[Portal] Failed to load permitted cities:', err);
    } finally {
      setPortalLoading(false);
    }
  };

  useEffect(() => {
    if (hud?.activeModal === 'tunnel_portal') {
      void refreshPortalDestinations();
    }
  }, [hud?.activeModal, authUser?.uid]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await authManager.loginWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAuthError(
        msg.includes('popup-closed')
          ? t('Jendela login ditutup sebelum selesai.', 'Sign-in popup was closed before completing.')
          : t('Gagal masuk dengan Google. Coba lagi.', 'Google Sign-In failed. Please try again.')
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (authUser && engineRef.current) {
      engineRef.current.flushPositionToLocalStorage();
      await multiplayerManager.markOffline(authUser);
      await playerManager.flushPendingSave(authUser, engineRef.current.getCloudSaveSnapshot());
    }
    await authManager.logout();
    engineRef.current?.resetGuestSpawnAfterLogout();
    engineRef.current?.showNotification(t('Berhasil keluar dari akun Google.', 'Signed out of Google account.'));
  };

  const handleManualCloudSync = async () => {
    if (!authUser || !engineRef.current) return;
    setCloudSyncStatus(t('Menyimpan...', 'Saving...'));
    try {
      await playerManager.flushPendingSave(authUser, engineRef.current.getCloudSaveSnapshot());
      setCloudSyncStatus(t('Tersinkron Cloud', 'Cloud Synced'));
      engineRef.current.showNotification(t('Progres berhasil disimpan ke Cloud!', 'Progress synced to Cloud!'));
    } catch {
      setCloudSyncStatus(t('Gagal Sinkron', 'Sync Failed'));
    }
  };

  const handleSaveCitySettings = async (
    name: string,
    accessMode: CityAccessMode,
    allowedVisitors: string[]
  ) => {
    if (!authUser || !ownCity) return;
    await cityPortalManager.updateOwnCitySettings(authUser, ownCity.cityId, {
      name,
      accessMode,
      allowedVisitors,
    });
    const updatedCity: PersonalCityMeta = {
      ...ownCity,
      name: name.trim().slice(0, 64) || ownCity.name,
      accessMode,
      allowedVisitors,
    };
    setOwnCity(updatedCity);
    engineRef.current?.showNotification(
      t(`Kota Pribadi "${updatedCity.name}" (${updatedCity.accessMode}) diperbarui!`, `Personal City "${updatedCity.name}" updated!`)
    );
  };

  const enterCityAndLoadObjects = async (city: PersonalCityMeta) => {
    const fullMeta = (await cityPortalManager.getCityMetaById(city.cityId)) || city;
    engineRef.current?.enterPersonalCity(fullMeta);
    const isOwn = Boolean(
      (!authUser && fullMeta.cityId === 'city_local_preview') ||
        (authUser && fullMeta.ownerId === authUser.uid)
    );
    if (!isOwn) {
      const objs = await cityPortalManager.loadCityObjectsForVisitor(fullMeta.cityId);
      engineRef.current?.applyPersonalCityObjects(objs);
    }
    if (authUser) {
      const snap = engineRef.current?.getLocalPresenceSnapshot();
      if (snap) void multiplayerManager.publishPresence(authUser, snap, { force: true });
    }
  };

  const handleRequestVisit = async (city: PersonalCityMeta) => {
    if (!authUser) {
      void handleGoogleSignIn();
      return;
    }
    if (city.ownerId === authUser.uid) {
      await enterCityAndLoadObjects(city);
      return;
    }

    setVisitBusy(true);
    try {
      visitWatchUnsubRef.current?.();
      const req = await multiplayerManager.sendVisitRequest(authUser, city);
      setActiveVisitRequest(req);
      engineRef.current?.showNotification(
        t(
          `Permintaan berkunjung dikirim ke ${city.ownerName}. Menunggu konfirmasi...`,
          `Visit request sent to ${city.ownerName}. Waiting for confirmation...`
        )
      );

      let handledApproval = false;
      visitWatchUnsubRef.current = multiplayerManager.watchVisitRequest(req.requestId, (updated) => {
        if (!updated) return;
        setActiveVisitRequest(updated);
        if (updated.status === 'approved' && !handledApproval) {
          handledApproval = true;
          visitWatchUnsubRef.current?.();
          visitWatchUnsubRef.current = null;
          setActiveVisitRequest(null);
          soundSystem.playWakeUpChime();
          void enterCityAndLoadObjects(city);
        } else if (updated.status === 'rejected') {
          visitWatchUnsubRef.current?.();
          visitWatchUnsubRef.current = null;
          engineRef.current?.showNotification(
            t(
              `Permintaan berkunjung ke "${city.name}" ditolak pemilik.`,
              `Visit request to "${city.name}" was declined.`
            )
          );
        }
      });
    } catch {
      engineRef.current?.showNotification(
        t('Gagal mengirim permintaan berkunjung. Coba lagi.', 'Failed to send visit request.')
      );
    } finally {
      setVisitBusy(false);
    }
  };

  const handleCancelVisitRequest = async (requestId: string) => {
    visitWatchUnsubRef.current?.();
    visitWatchUnsubRef.current = null;
    await multiplayerManager.cancelVisitRequest(requestId);
    setActiveVisitRequest(null);
  };

  const handleRespondToVisitRequest = async (requestId: string, decision: 'approved' | 'rejected') => {
    setVisitResponseBusyId(requestId);
    try {
      await multiplayerManager.respondToVisitRequest(requestId, decision);
      engineRef.current?.showNotification(
        decision === 'approved'
          ? t('Permintaan berkunjung disetujui! Temanmu segera masuk.', 'Visit approved! Your friend is entering.')
          : t('Permintaan berkunjung ditolak.', 'Visit request declined.')
      );
    } catch {
      engineRef.current?.showNotification(t('Gagal memproses konfirmasi.', 'Failed to respond to request.'));
    } finally {
      setVisitResponseBusyId(null);
    }
  };

  const handleSendMultiplayerChat = (text: string) => {
    if (!authUser || !engineRef.current) return;
    engineRef.current.setLocalChatBubble(text);
    const snap = engineRef.current.getLocalPresenceSnapshot();
    void multiplayerManager.publishPresence(authUser, snap, { chatText: text, force: true });
    engineRef.current.showNotification(`💬 ${text}`);
  };

  const viewportTapStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);

  // Camera look drag handlers on the 3D viewport (disabled in Character Studio so OrbitControls owns input)
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (topMenuOpen) setTopMenuOpen(false);
    if (mpOpen) setMpOpen(false);
    if (hud?.interactionMenuOpen) engineRef.current?.closeInteractionMenu();
    if (hud?.activeModal === 'character') return;
    viewportTapStartRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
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
    if (
      viewportTapStartRef.current &&
      viewportTapStartRef.current.pointerId === e.pointerId
    ) {
      const tapDist = Math.hypot(
        e.clientX - viewportTapStartRef.current.x,
        e.clientY - viewportTapStartRef.current.y
      );
      viewportTapStartRef.current = null;
      if (tapDist < 8 && hud?.worldMode === 'personal_city' && hud?.activeModal === 'none') {
        engineRef.current?.handlePersonalCityViewportTap(e.clientX, e.clientY);
      }
    }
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

  if (engineBootError) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#090d16] p-6 text-center">
        <div className="max-w-md w-full bg-[#111827] border border-red-500/40 rounded-2xl p-6 space-y-4">
          <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto" />
          <h1 className="text-xl font-bold font-display text-white">
            {t('Gagal Memuat Dunia 3D', 'Failed to Load 3D World')}
          </h1>
          <p className="text-xs text-slate-300 font-mono bg-[#090d16] p-3 rounded-xl border border-white/10 break-words text-left">
            {engineBootError}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm cursor-pointer"
          >
            {t('Muat Ulang Game', 'Reload Game')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 w-screen h-[100dvh] overflow-hidden bg-[#090d16] select-none'
          : 'relative w-full h-full overflow-hidden bg-[#090d16] select-none'
      }
    >
      {/* Isolated WebGL Canvas Container */}
      <div
        ref={canvasMountRef}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerUp}
        onPointerCancel={handleViewportPointerUp}
        className="w-full h-full touch-none cursor-grab active:cursor-grabbing"
      />

      {/* Initial 3D Engine Loading Indicator before first HUD frame */}
      {!hud && (
        <div className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-3.5 bg-[#090d16] text-slate-100 p-6 text-center">
          <div className="w-10 h-10 rounded-full border-[3px] border-sky-400/25 border-t-sky-400 animate-spin" />
          <div className="text-base font-bold font-display tracking-wide">
            Mini Life City: Adventure City
          </div>
          <div className="text-xs text-slate-400">
            {t('Membangun kota 3D...', 'Building 3D world...')}
          </div>
        </div>
      )}

      {/* Compact Top-Left Menu Trigger + Dropdown + Transparent Borderless Info Stack */}
      {hud && hud.activeModal !== 'character' && (() => {
        const localCityId = hud.activePersonalCity?.cityId || '';
        const sameWorldOnlineCount =
          onlinePlayers.filter(
            (p) =>
              p.worldMode === hud.worldMode &&
              (hud.worldMode === 'adventure_city' || p.cityId === localCityId)
          ).length + (authUser ? 1 : 0);
        const menuNeedsAttention =
          hud.started &&
          !hud.paused &&
          (!hud.staminaBonusClaimed ||
            Boolean(hud.pendingJobOffer) ||
            Boolean(hud.activeCourierJob) ||
            (hud.ownedProperties.length > 0 && hud.propertyRentCooldownSec === 0));

        return (
          <div className="fixed top-2.5 left-2.5 z-30 flex items-start gap-1.5 max-w-[calc(100vw-138px)] sm:max-w-[calc(100vw-170px)]">
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMpOpen(false);
                  setTopMenuOpen((prev) => !prev);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#090d16]/75 hover:bg-[#111827]/90 border border-white/15 text-[11px] text-slate-100 shadow-md backdrop-blur-sm transition-colors cursor-pointer"
              >
                <Menu className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="font-semibold text-white">{t('Menu', 'Menu')}</span>
                {menuNeedsAttention && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
                )}
                <ChevronDown
                  className={`w-3 h-3 text-slate-400 transition-transform ${topMenuOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {/* Dropdown Menu containing all top action buttons */}
              {topMenuOpen && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  className="absolute left-0 top-full mt-1 z-40 w-64 max-h-[calc(100dvh-56px)] flex flex-col overflow-hidden bg-[#090d16]/95 border border-white/15 rounded-xl shadow-2xl text-xs backdrop-blur-md"
                >
                  <div className="shrink-0 px-2.5 py-1.5 border-b border-white/10 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-bold font-display text-white tracking-wide text-[11px] truncate">
                        MINI LIFE CITY
                      </span>
                      <span className="text-[10px] text-cyan-300 font-mono-num">[{hud.currentCityCode}]</span>
                    </div>
                    {(topMenuScroll.canUp || topMenuScroll.canDown) && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={t('Gulir ke atas', 'Scroll up')}
                          disabled={!topMenuScroll.canUp}
                          onClick={() =>
                            topMenuScrollRef.current?.scrollBy({ top: -115, behavior: 'smooth' })
                          }
                          className="p-1 rounded-md bg-slate-800/90 hover:bg-slate-700 disabled:opacity-30 text-amber-300 disabled:text-slate-500 transition-colors cursor-pointer disabled:cursor-default"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={t('Gulir ke bawah', 'Scroll down')}
                          disabled={!topMenuScroll.canDown}
                          onClick={() =>
                            topMenuScrollRef.current?.scrollBy({ top: 115, behavior: 'smooth' })
                          }
                          className="p-1 rounded-md bg-slate-800/90 hover:bg-slate-700 disabled:opacity-30 text-amber-300 disabled:text-slate-500 transition-colors cursor-pointer disabled:cursor-default"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {topMenuScroll.canUp && (
                    <button
                      type="button"
                      onClick={() =>
                        topMenuScrollRef.current?.scrollBy({ top: -115, behavior: 'smooth' })
                      }
                      className="shrink-0 w-full py-0.5 bg-slate-900/95 hover:bg-slate-800 border-b border-white/10 text-amber-300 flex items-center justify-center gap-1 text-[10px] font-semibold cursor-pointer"
                    >
                      <ChevronUp className="w-3 h-3" />
                      <span>{t('Atas', 'Up')}</span>
                    </button>
                  )}

                  <div
                    ref={topMenuScrollRef}
                    onScroll={syncTopMenuScroll}
                    className="flex-1 min-h-0 overflow-y-auto touch-pan-y overscroll-contain settings-scroll p-1.5 space-y-0.5"
                  >

                  {hud.started && !hud.paused && !hud.staminaBonusClaimed && (
                    <button
                      type="button"
                      onClick={() => {
                        setTopMenuOpen(false);
                        engineRef.current?.claimStarterStaminaBonus();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold transition-colors cursor-pointer"
                    >
                      <Zap className="w-4 h-4 shrink-0" />
                      <span>{t('Klaim Bonus Stamina', 'Claim Stamina Bonus')}</span>
                    </button>
                  )}

                  {hud.started && !hud.paused && hud.energyPacks.mealCount > 0 && hud.stamina < 85 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTopMenuOpen(false);
                        engineRef.current?.useEnergyPack('meal');
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300 font-bold transition-colors cursor-pointer"
                    >
                      <Zap className="w-4 h-4 shrink-0" />
                      <span>{t(`Isi Stamina (x${hud.energyPacks.mealCount})`, `Refill Stamina (x${hud.energyPacks.mealCount})`)}</span>
                    </button>
                  )}

                  {hud.started && !hud.paused && hud.energyPacks.turboCount > 0 && hud.turboBoostTimer <= 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTopMenuOpen(false);
                        engineRef.current?.useEnergyPack('turbo');
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 font-bold transition-colors cursor-pointer"
                    >
                      <Rocket className="w-4 h-4 shrink-0" />
                      <span>{t(`Turbo (x${hud.energyPacks.turboCount})`, `Turbo (x${hud.energyPacks.turboCount})`)}</span>
                    </button>
                  )}

                  {hud.started && !hud.paused && hud.inBus && (
                    <button
                      type="button"
                      onClick={() => {
                        setTopMenuOpen(false);
                        engineRef.current?.openBusTransportModal();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 font-bold transition-colors cursor-pointer"
                    >
                      <Bus className="w-4 h-4 shrink-0" />
                      <span>{t('Tujuan Bus', 'Bus Routes')}</span>
                    </button>
                  )}

                  {hud.started && !hud.paused && (
                    <button
                      type="button"
                      onClick={() => {
                        setTopMenuOpen(false);
                        setMpOpen(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 text-sky-200 hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Users className="w-4 h-4 text-sky-400 shrink-0" />
                        <span>{t('Main Bareng Online', 'Online Multiplayer')}</span>
                      </span>
                      <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-mono-num font-bold">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        {sameWorldOnlineCount}
                      </span>
                    </button>
                  )}

                  <button
                    onClick={() => {
                      engineRef.current?.cycleCameraMode();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Camera className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>{t('Kamera (C)', 'Camera (C)')}</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[10px] font-semibold">
                      {cameraModeLabel}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      engineRef.current?.toggleHideCharacter();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      {hud.hideCharacter ? (
                        <EyeOff className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <Eye className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span>{t('Hide Karakter / POV (V)', 'Hide Character / POV (V)')}</span>
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        hud.hideCharacter
                          ? 'bg-emerald-500/25 text-emerald-300'
                          : 'bg-slate-700/70 text-slate-400'
                      }`}
                    >
                      {hud.hideCharacter ? 'ON' : 'OFF'}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      void handleToggleFullscreen();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      {isFullscreen ? (
                        <Minimize2 className="w-4 h-4 text-sky-400 shrink-0" />
                      ) : (
                        <Maximize2 className="w-4 h-4 text-sky-400 shrink-0" />
                      )}
                      <span>{t('Tampilan Layar Penuh', 'Fullscreen Mode')}</span>
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        isFullscreen
                          ? 'bg-sky-500/25 text-sky-300'
                          : 'bg-slate-700/70 text-slate-400'
                      }`}
                    >
                      {isFullscreen ? 'ON' : 'OFF'}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      setTopMenuOpen(false);
                      engineRef.current?.toggleModal('map');
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 hover:bg-slate-800 transition-colors cursor-pointer ${
                      hud.activeModal === 'map' ? 'bg-slate-800 text-amber-400 font-semibold' : 'text-slate-200'
                    }`}
                  >
                    <MapIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{t('Peta Kota & Cari Lokasi', 'World Map & Search')}</span>
                  </button>
                  <button
                    onClick={() => {
                      setTopMenuOpen(false);
                      engineRef.current?.toggleModal('inventory');
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 hover:bg-slate-800 transition-colors cursor-pointer ${
                      hud.activeModal === 'inventory' ? 'bg-slate-800 text-amber-400 font-semibold' : 'text-slate-200'
                    }`}
                  >
                    <Fish className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>{t('Inventaris Ikan', 'Fish Inventory')} ({hud.inventory.length})</span>
                  </button>
                  <button
                    onClick={() => {
                      setTopMenuOpen(false);
                      engineRef.current?.toggleModal('jobs');
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 hover:bg-slate-800 transition-colors cursor-pointer ${
                      hud.activeModal === 'jobs' ? 'bg-slate-800 text-emerald-400 font-semibold' : 'text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Briefcase className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{t('Tugas, Kurir, Jasa & Misi', 'Jobs, Services & Quests')}</span>
                    </span>
                    {(hud.courierJobActive || hud.serviceJobActive || hud.pendingJobOffer) && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                        ON
                      </span>
                    )}
                  </button>
                  <button
                    onClick={() => {
                      setTopMenuOpen(false);
                      engineRef.current?.toggleModal('properties');
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 hover:bg-slate-800 transition-colors cursor-pointer ${
                      hud.activeModal === 'properties' ? 'bg-slate-800 text-cyan-400 font-semibold' : 'text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Home className="w-4 h-4 text-cyan-400 shrink-0" />
                      <span>{t('Properti & Sewa Rumah', 'Houses & Rental Income')}</span>
                    </span>
                    <span className="text-[10px] font-mono text-cyan-300">{hud.ownedProperties.length}</span>
                  </button>
                  <button
                    onClick={() => {
                      setTopMenuOpen(false);
                      engineRef.current?.toggleModal('profile');
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 hover:bg-slate-800 transition-colors cursor-pointer ${
                      hud.activeModal === 'profile' ? 'bg-slate-800 text-amber-400 font-semibold' : 'text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Landmark className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{t('Profil, Bank & Kota Pribadi', 'Profile, Bank & City')}</span>
                    </span>
                    <span className="text-[10px] font-mono text-emerald-300">{hud.bankBalance}$T</span>
                  </button>
                  <button
                    onClick={() => {
                      setTopMenuOpen(false);
                      engineRef.current?.navigateToDarkValleyTunnel();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 text-cyan-200 hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Compass className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>
                      {hud.worldMode === 'personal_city'
                        ? t('Terowongan Kembali (Adventure City)', 'Return Tunnel (Adventure City)')
                        : t('Terowongan Lembah (Kota Pribadi)', 'Dark Valley Tunnel (Personal City)')}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      setTopMenuOpen(false);
                      engineRef.current?.toggleModal('character');
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <User className="w-4 h-4 text-pink-400 shrink-0" />
                    <span>{t('Karakter', 'Character')}</span>
                  </button>
                  <button
                    onClick={() => {
                      setTopMenuOpen(false);
                      engineRef.current?.toggleModal('shop');
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 hover:bg-slate-800 transition-colors cursor-pointer ${
                      hud.activeModal === 'shop' ? 'bg-slate-800 text-amber-400 font-semibold' : 'text-slate-200'
                    }`}
                  >
                    <ShoppingBag className="w-4 h-4 text-purple-400 shrink-0" />
                    <span>{t('Toko Mobil', 'Car Shop')}</span>
                  </button>
                  <button
                    onClick={() => {
                      setTopMenuOpen(false);
                      engineRef.current?.toggleModal('controls');
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 hover:bg-slate-800 transition-colors cursor-pointer ${
                      hud.activeModal === 'controls' ? 'bg-slate-800 text-amber-400 font-semibold' : 'text-slate-200'
                    }`}
                  >
                    <Gamepad2 className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>{t('Panduan Kontrol', 'Controls Guide')}</span>
                  </button>
                  <button
                    onClick={() => {
                      setTopMenuOpen(false);
                      engineRef.current?.toggleModal('settings');
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 hover:bg-slate-800 transition-colors cursor-pointer ${
                      hud.activeModal === 'settings' ? 'bg-slate-800 text-amber-400 font-semibold' : 'text-slate-200'
                    }`}
                  >
                    <Settings className="w-4 h-4 text-slate-300 shrink-0" />
                    <span>{t('Pengaturan & Bahasa', 'Settings & Language')}</span>
                  </button>
                  </div>

                  {topMenuScroll.canDown && (
                    <button
                      type="button"
                      onClick={() =>
                        topMenuScrollRef.current?.scrollBy({ top: 115, behavior: 'smooth' })
                      }
                      className="shrink-0 w-full py-0.5 bg-slate-900/95 hover:bg-slate-800 border-t border-white/10 text-amber-300 flex items-center justify-center gap-1 text-[10px] font-semibold cursor-pointer"
                    >
                      <ChevronDown className="w-3 h-3" />
                      <span>{t('Bawah', 'Down')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Controlled Multiplayer Popover opened from Dropdown */}
            {hud.started && !hud.paused && (
              <Suspense fallback={null}>
                <MultiplayerOverlay
                  hud={hud}
                  isSignedIn={Boolean(authUser)}
                  isVerified={Boolean(authUser?.emailVerified)}
                  onlinePlayers={onlinePlayers}
                  syncError={mpSyncError}
                  isEn={isEn}
                  open={mpOpen}
                  onOpenChange={setMpOpen}
                  hideTrigger
                  onSignIn={() => void handleGoogleSignIn()}
                  onTeleportToPlayer={(p) => engineRef.current?.teleportNearPlayer(p.x, p.z, p.displayName)}
                  onSendChat={handleSendMultiplayerChat}
                />
              </Suspense>
            )}

            {/* Compact Info Card Right of Menu: Semi-Transparent Black, Borderless, Thin Padding */}
            <div className="pointer-events-none flex flex-col items-start gap-0.5 text-[10px] sm:text-[11px] leading-tight bg-black/50 border-0 px-2 py-1 rounded-lg backdrop-blur-[2px] min-w-0">
              {/* Stats + Location + Online Count */}
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 bg-transparent border-0">
                <span className="font-mono-num text-amber-300 font-bold">Lv.{hud.level}</span>
                <span className="text-white/40">·</span>
                <span className="font-mono-num text-emerald-400 font-bold" title="TAR">{hud.money}$T</span>
                <span className="text-white/40">·</span>
                <span className="font-mono-num text-slate-100 font-semibold">{formatClock(hud.timeOfDay)}</span>
                {(hud.weather !== 'clear' || hud.inSnowRegion) && (
                  hud.weather === 'rain' ? (
                    <CloudRain className="w-3 h-3 text-sky-300 shrink-0" />
                  ) : (
                    <Snowflake className="w-3 h-3 text-cyan-200 shrink-0" />
                  )
                )}
                <span className="text-white/40">·</span>
                <span className="inline-flex items-center gap-1 max-w-[130px] sm:max-w-[200px] truncate">
                  <MapPin className="w-2.5 h-2.5 text-cyan-300 shrink-0" />
                  <span className="font-mono-num font-bold text-cyan-300 shrink-0">[{hud.currentCityCode}]</span>
                  <span className="text-slate-100 font-medium truncate">{hud.currentCityName}</span>
                </span>
                {hud.started && (
                  <>
                    <span className="text-white/40">·</span>
                    <span className="inline-flex items-center gap-1 text-sky-200 font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                      <span>{t('Online', 'Online')}: {sameWorldOnlineCount}</span>
                    </span>
                  </>
                )}
              </div>

              {/* Compact Borderless Transparent Stamina Info */}
              {hud.started && (
                <div className="flex items-center gap-1.5 bg-transparent border-0">
                  <Zap
                    className={`w-3 h-3 shrink-0 ${
                      hud.stamina < 25
                        ? 'text-rose-400 animate-pulse'
                        : hud.stamina < 35
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }`}
                  />
                  <div className="w-16 sm:w-24 h-1.5 rounded-full bg-white/15 overflow-hidden border-0">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        hud.stamina < 25
                          ? 'bg-rose-500'
                          : hud.stamina < 35
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, hud.stamina))}%` }}
                    />
                  </div>
                  <span
                    className={`font-mono-num font-bold shrink-0 ${
                      hud.stamina < 25
                        ? 'text-rose-300'
                        : hud.stamina < 35
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {hud.stamina}%
                  </span>
                  {hud.stamina < 35 && (
                    <span className="text-[9px] font-semibold text-amber-300 shrink-0">
                      · {t('Lelah', 'Tired')}
                    </span>
                  )}
                  {hud.stamina >= 80 && (
                    <span className="hidden sm:inline text-[9px] font-semibold text-emerald-300 shrink-0">
                      · {t('Prima', 'Prime')}
                    </span>
                  )}
                </div>
              )}

              {/* Active Vehicle / Ride / Boost / Mission Info */}
              {hud.started && !hud.paused && (
                <>
                  {hud.inTrain && (
                    <div className="flex items-center gap-1.5 bg-transparent border-0 text-amber-200">
                      <Train className="w-3 h-3 text-amber-400 shrink-0" />
                      <span className="font-semibold">
                        {t('Kereta', 'Train')} · {hud.trainStationName || t('Rute Kota', 'City Route')}
                      </span>
                      <span className="font-mono-num font-bold text-white">{hud.speedKmh} KM/H</span>
                    </div>
                  )}
                  {hud.inExpressTrain && (
                    <div className="flex items-center gap-1.5 bg-transparent border-0 text-emerald-200">
                      <Train className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span className="font-semibold">
                        {t('Kereta Cepat', 'Express Train')} · {hud.expressTrainStationName || t('Metropolitan', 'Metro Loop')}
                      </span>
                      <span className="font-mono-num font-bold text-white">{hud.speedKmh} KM/H</span>
                    </div>
                  )}
                  {hud.inCableCar && (
                    <div className="flex items-center gap-1.5 bg-transparent border-0 text-cyan-200">
                      <Train className="w-3 h-3 text-cyan-400 shrink-0" />
                      <span className="font-semibold">
                        {t('KRL Gantung', 'Sky Monorail')} · {hud.cableCarStationName || t('Antar-Kota', 'Inter-City')}
                      </span>
                      <span className="font-mono-num font-bold text-white">{hud.speedKmh} KM/H</span>
                    </div>
                  )}
                  {(hud.inFerrisWheel || hud.activeParkRide) && (
                    <div className="flex items-center gap-1.5 bg-transparent border-0 text-purple-200">
                      <Sparkles className="w-3 h-3 text-purple-300 shrink-0" />
                      <span className="font-semibold">
                        {t('Naik', 'Riding')}{' '}
                        {hud.activeParkRide === 'carousel'
                          ? t('Komidi Putar', 'Carousel')
                          : hud.activeParkRide === 'swing'
                          ? t('Ayunan Taman', 'Park Swing')
                          : hud.activeParkRide === 'pirate_ship'
                          ? t('Kapal Kora-Kora', 'Pirate Ship')
                          : hud.activeParkRide === 'giant_slide'
                          ? t('Perosotan Raksasa', 'Giant Spiral Slide')
                          : hud.activeParkRide === 'halfpipe'
                          ? t('Half-Pipe Leter U', 'Half-Pipe U-Ramp')
                          : t('Bianglala Raksasa', 'Giant Ferris Wheel')}
                      </span>
                    </div>
                  )}
                  {hud.inVehicle && !hud.inTrain && !hud.inCableCar && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 bg-transparent border-0">
                      <span className="text-slate-100 font-semibold">{hud.activeVehicleName}</span>
                      {hud.isPillion && (
                        <span className="text-amber-300 font-extrabold text-[9px]">
                          {hud.ridingDriverName
                            ? t(`BONCENG · ${hud.ridingDriverName}`, `RIDING · ${hud.ridingDriverName}`)
                            : t('BONCENG', 'PILLION')}
                        </span>
                      )}
                      {(hud.maxPassengers ?? 0) > 0 && (
                        <span className="font-mono-num font-bold text-sky-300 text-[9px]">
                          👥 {(hud.passengerCount ?? 0) + 1}/{(hud.maxPassengers ?? 0) + 1}
                        </span>
                      )}
                      <span className="font-mono-num font-bold text-amber-300">{hud.speedKmh} KM/H</span>
                      {hud.inHelicopter && (
                        <span className="font-mono-num font-bold text-sky-300 text-[9px]">
                          ALT {hud.altitude}m
                        </span>
                      )}
                      <span className="inline-flex items-center gap-0.5 text-slate-100 font-mono-num">
                        <Fuel className="w-2.5 h-2.5 text-amber-400" />
                        {hud.fuel}%
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-slate-100 font-mono-num">
                        <Wrench className="w-2.5 h-2.5 text-sky-400" />
                        {hud.vehicleHealth}%
                      </span>
                      {hud.inHelicopter && (
                        <span className="text-[9px] text-slate-300 hidden sm:inline">
                          {t('Space/R Naik · Shift/Q Turun', 'Space/R Up · Shift/Q Down')}
                        </span>
                      )}
                    </div>
                  )}
                  {(hud.turboBoostTimer > 0 || hud.staminaShieldTimer > 0 || hud.speedBoostTimer > 0) && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 bg-transparent border-0">
                      {hud.turboBoostTimer > 0 && (
                        <span className="inline-flex items-center gap-1 text-amber-200">
                          <Rocket className="w-3 h-3 text-amber-400 shrink-0" />
                          <span>
                            {t('Turbo', 'Turbo')} <strong className="font-mono-num text-white">{hud.turboBoostTimer}s</strong>
                          </span>
                        </span>
                      )}
                      {hud.staminaShieldTimer > 0 && (
                        <span className="inline-flex items-center gap-1 text-cyan-200">
                          <Shield className="w-3 h-3 text-cyan-400 shrink-0" />
                          <span>
                            {t('Perisai', 'Shield')} <strong className="font-mono-num text-white">{hud.staminaShieldTimer}s</strong>
                          </span>
                        </span>
                      )}
                      {hud.speedBoostTimer > 0 && (
                        <span className="inline-flex items-center gap-1 text-pink-200">
                          <Zap className="w-3 h-3 text-pink-400 shrink-0" />
                          <span>
                            {t('Energi', 'Boost')} <strong className="font-mono-num text-white">{hud.speedBoostTimer}{t('d', 's')}</strong>
                          </span>
                        </span>
                      )}
                    </div>
                  )}
                  {hud.timedRushMission?.status === 'active' && (
                    <div className="flex items-center gap-1 bg-transparent border-0 text-amber-200">
                      <Clock className="w-3 h-3 text-amber-400 shrink-0 animate-pulse" />
                      <span>
                        {hud.timedRushMission.destinationName} ·{' '}
                        <strong className="font-mono-num text-amber-300">
                          {Math.ceil(hud.timedRushMission.timeLeftSec)}s
                        </strong>{' '}
                        (+{hud.timedRushMission.reward}$T)
                      </span>
                    </div>
                  )}
                  {hud.missionsActive && hud.activeMission && hud.activeMissionTimeLeft !== null && (
                    <div className="flex items-center gap-1 bg-transparent border-0 text-yellow-200">
                      <Clock className="w-3 h-3 text-yellow-400 shrink-0" />
                      <span>
                        {hud.activeMission.title} ·{' '}
                        <strong className="font-mono-num text-yellow-300">{hud.activeMissionTimeLeft}s</strong>
                      </span>
                    </div>
                  )}
                  {hud.activeCourierJob && (
                    <div className="flex items-center gap-1 bg-transparent border-0 text-slate-100">
                      <Briefcase className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span>
                        {hud.activeCourierJob.jobKind === 'clean_house' || hud.activeCourierJob.jobKind === 'repair_house'
                          ? `${hud.activeCourierJob.title} · ${hud.activeCourierJob.dropoffLabel}`
                          : hud.activeCourierJob.pickedUp
                            ? `${t('Antar ke', 'Deliver to')} ${hud.activeCourierJob.dropoffLabel}`
                            : hud.activeCourierJob.jobKind === 'food_shop'
                              ? t(`Beli ${hud.activeCourierJob.requiredItemName} di kedai mana saja`, `Buy ${hud.activeCourierJob.requiredItemName} at any shop`)
                              : hud.activeCourierJob.jobKind === 'farm_supply'
                                ? t(`Beli ${hud.activeCourierJob.requiredItemName} di Toko Pupuk & Bibit`, `Buy ${hud.activeCourierJob.requiredItemName} at Agri Supply`)
                                : hud.activeCourierJob.jobKind === 'farm_harvest'
                                  ? t(`Ambil hasil panen di ${hud.activeCourierJob.pickupLabel}`, `Pick up harvest at ${hud.activeCourierJob.pickupLabel}`)
                                  : hud.activeCourierJob.jobKind === 'fresh_fish'
                                    ? t(`Cari/Beli Ikan ${hud.activeCourierJob.requiredFishRarity}`, `Catch/Buy ${hud.activeCourierJob.requiredFishRarity} Fish`)
                                    : `${t('Jemput di', 'Pick up at')} ${hud.activeCourierJob.pickupLabel}`}
                        {' · '}
                        <strong className="text-emerald-400">+{hud.activeCourierJob.reward}$T</strong>
                      </span>
                    </div>
                  )}
                  {hud.hasDeliveryPackage && (
                    <div className="flex items-center gap-1 bg-transparent border-0 text-amber-300 font-semibold">
                      <Package className="w-3 h-3 shrink-0" />
                      <span>{t('Antar Paket ke Bengkel Kota', 'Deliver Package to City Workshop')}</span>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* Real-Time Infinite Procedural Scrolling Radar Mini-Map (Top-Right Corner) */}
      {hud && hud.started && !hud.paused && hud.activeModal !== 'character' && (() => {
        const px = hud.playerPos.x;
        const pz = hud.playerPos.z;
        const normRot = Math.atan2(Math.sin(hud.playerPos.rot), Math.cos(hud.playerPos.rot));
        const headingDeg = 180 - (hud.playerPos.rot * 180) / Math.PI;
        const { mx: baseMx, mz: baseMz } = getMacroCellCoords(px, pz);

        // Priority GPS target: active Courier/Service target, else active Timed Rush, else Story Mission
        const courierTarget = hud.activeCourierJob
          ? hud.activeCourierJob.pickedUp
            ? hud.activeCourierJob.dropoffPos
            : hud.activeCourierJob.pickupPos
          : null;
        const rushTarget =
          hud.timedRushMission?.status === 'active' ? hud.timedRushMission.targetPos : undefined;
        const target =
          courierTarget || rushTarget || (hud.missionsActive ? hud.activeMission?.targetPos : undefined);
        const targetColor = courierTarget ? '#10b981' : rushTarget ? '#f59e0b' : '#fbbf24';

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

        // Active GPS manual guidance target ("Mulai Pandu") following shortest road route
        const navTarget = activeNavTarget;
        const isMinimapHeadingUp = Boolean(navTarget);
        const liveNavRoute =
          navTarget && baseActiveNavRoute ? attachLiveStartToRoute(baseActiveNavRoute, px, pz) : null;
        const navRoutePoints =
          liveNavRoute && liveNavRoute.points.length >= 2
            ? liveNavRoute.points
            : navTarget
            ? [
                { x: px, z: pz },
                { x: navTarget.x, z: navTarget.z },
              ]
            : [];
        const navRouteStr =
          navRoutePoints.length >= 2
            ? navRoutePoints.map((pt) => `${pt.x.toFixed(1)},${pt.z.toFixed(1)}`).join(' ')
            : '';
        const navDist = liveNavRoute
          ? liveNavRoute.totalDistance
          : navTarget
          ? Math.hypot(navTarget.x - px, navTarget.z - pz)
          : 0;
        // In heading-up guidance mode, transform route points to rotated screen coordinates so exit arrow hugs the visible square border
        let navExit = { x: 0, z: 0, angle: 0, isClamped: false };
        if (navTarget && navRoutePoints.length >= 2) {
          if (isMinimapHeadingUp) {
            const theta = (-headingDeg * Math.PI) / 180;
            const cosT = Math.cos(theta);
            const sinT = Math.sin(theta);
            const screenRoutePts = navRoutePoints.map((pt) => {
              const dx = pt.x - px;
              const dz = pt.z - pz;
              return {
                x: px + dx * cosT - dz * sinT,
                z: pz + dx * sinT + dz * cosT,
              };
            });
            navExit = findPolylineMinimapExit(screenRoutePts, px, pz, 108);
          } else {
            navExit = findPolylineMinimapExit(navRoutePoints, px, pz, 108);
          }
        }
        const navPinX = navExit.x;
        const navPinZ = navExit.z;
        const navAngleDeg = navExit.angle;
        const isNavClamped = navExit.isClamped;
        const chevronHalfBound = isMinimapHeadingUp ? 175 : 115;
        const navChevrons =
          navTarget && navRoutePoints.length >= 2
            ? sampleChevronsAlongPolyline(navRoutePoints, 32, 10, {
                minX: px - chevronHalfBound,
                maxX: px + chevronHalfBound,
                minZ: pz - chevronHalfBound,
                maxZ: pz + chevronHalfBound,
              })
            : [];

        const badgeTarget = navTarget || target;
        const badgeColorClass = navTarget ? 'text-cyan-300' : 'text-emerald-400';

        const radarCells = [];
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            radarCells.push(getMacroCellData(baseMx + dx, baseMz + dz));
          }
        }
        const railPointsStr = RAIL_LOOP_POINTS.map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' ');
        const expressRailPointsStr = EXPRESS_RAIL_LOOP_POINTS.map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' ');
        const cableCarPointsStr = CABLE_CAR_LOOP_POINTS.map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' ');
        const miniRiverRadius = isMinimapHeadingUp ? 190 : 145;
        const miniRivers = buildRiverPolylines(px, pz, miniRiverRadius);
        const miniSmallRivers = getSmallRiverPolylinesInBounds(px, pz, miniRiverRadius);
        const miniSeaLakes = getSeaLakesInBounds(px, pz, 260).map((sea) => ({
          sea,
          polys: getSeaLakeSvgPolygons(sea),
          pier: getSeaLakePierCoords(sea),
          isCold: isSnowRegionAt(sea.cx, sea.cz),
        }));
        const miniMountainTrails = getMountainTrailsInBounds(px, pz, 220);
        const miniPlantations = getPlantationsInBounds(px, pz, 220);
        const miniWarehouses = getWarehousesInBounds(px, pz, 220);
        const miniAgriShops = getAgriShopsInBounds(px, pz, 220);

        return (
          <div className="fixed top-2.5 right-2.5 z-20 flex flex-col items-end gap-0.5">
            <div className="relative w-28 h-28 sm:w-36 sm:h-36 rounded-xl bg-[#1b3a2a]/85 border-0 overflow-hidden">
              <div className={`absolute top-1 left-1 z-10 flex items-center gap-0.5 text-[9px] font-mono-num font-bold ${isMinimapHeadingUp ? 'text-cyan-300' : 'text-amber-300'} bg-transparent border-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]`}>
                <Compass className={`w-2.5 h-2.5 ${isMinimapHeadingUp ? 'text-cyan-300' : 'text-amber-300'}`} />
                <span>
                  {Math.abs(normRot) < 0.8
                    ? 'S'
                    : Math.abs(normRot - Math.PI / 2) < 0.8
                    ? 'T'
                    : Math.abs(normRot + Math.PI / 2) < 0.8
                    ? 'B'
                    : 'U'}
                </span>
              </div>

              {badgeTarget && (
                <div className={`absolute top-1 right-1 z-10 text-[9px] font-mono-num font-bold ${badgeColorClass} bg-transparent border-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]`}>
                  {Math.round(navTarget ? navDist : Math.hypot(px - badgeTarget.x, pz - badgeTarget.z))}m
                </div>
              )}

              <div className="relative w-full h-full">
                <svg
                  viewBox={`${px - 125} ${pz - 125} 250 250`}
                  className="w-full h-full block"
                  preserveAspectRatio="xMidYMid slice"
                >
                  <g transform={isMinimapHeadingUp ? `rotate(${(-headingDeg).toFixed(1)} ${px} ${pz})` : undefined}>
                  {/* Infinite Procedural Snow & Highland Regions, City Hubs & Small Lakes */}
                  {radarCells.map((cell) => {
                    const isSnow = isSnowMacroCell(cell.mx, cell.mz);
                    const isHighland = isHighlandMacroCell(cell.mx, cell.mz);
                    const isMetro = isMetropolitanMacroCell(cell.mx, cell.mz);
                    return (
                      <g key={`mbg-${cell.mx},${cell.mz}`}>
                        {isHighland && !isSnow && (
                          <rect
                            x={cell.mx * 320 - 160}
                            y={cell.mz * 320 - 160}
                            width={320}
                            height={320}
                            fill="#7c5627"
                            stroke="#d97706"
                            strokeWidth={2}
                            strokeDasharray="10 6"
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
                            strokeWidth={isHighland ? 2 : 0}
                            strokeDasharray={isHighland ? '10 6' : undefined}
                            opacity={0.78}
                          />
                        )}
                        {cell.biome === 'city' && (
                          <circle
                            cx={cell.hubX}
                            cy={cell.hubZ}
                            r={isMetro ? 88 : 54}
                            fill={isMetro ? '#312e81' : isSnow ? '#64748b' : isHighland ? '#3b2f24' : '#263549'}
                            stroke={isMetro ? '#a855f7' : 'none'}
                            strokeWidth={isMetro ? 3 : 0}
                            opacity={0.72}
                          />
                        )}
                        {cell.lake && (
                          <circle cx={cell.lake.x} cy={cell.lake.z} r={cell.lake.r} fill={isSnow ? '#7dd3fc' : '#0ea5e9'} opacity={0.85} />
                        )}
                      </g>
                    );
                  })}

                  {/* Plantations (Perkebunan) & Mountain Hiking Trails (Jalan Setapak) */}
                  {miniPlantations.map((pl) => (
                    <g key={`mpl-${pl.id}`} transform={`translate(${pl.x}, ${pl.z})`}>
                      <rect x={-16} y={-12} width={32} height={24} rx={3} fill="#15803d" stroke="#84cc16" strokeWidth={1.6} opacity={0.92} />
                      <line x1={-11} y1={-4} x2={11} y2={-4} stroke="#a3e635" strokeWidth={1.5} />
                      <line x1={-11} y1={4} x2={11} y2={4} stroke="#a3e635" strokeWidth={1.5} />
                    </g>
                  ))}
                  {miniMountainTrails.map((tr) => (
                    <g key={`mtr-${tr.id}`}>
                      <polyline
                        points={tr.points.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(' ')}
                        fill="none"
                        stroke="#fbbf24"
                        strokeWidth={3.2}
                        strokeDasharray="4 4"
                        strokeLinecap="round"
                      />
                      <line
                        x1={tr.streamA.x}
                        y1={tr.streamA.z}
                        x2={tr.streamB.x}
                        y2={tr.streamB.z}
                        stroke="#38bdf8"
                        strokeWidth={4.2}
                        strokeLinecap="round"
                      />
                      <circle cx={tr.bridgeX} cy={tr.bridgeZ} r={3.2} fill="#d97706" stroke="#fef3c7" strokeWidth={1} />
                      <circle cx={tr.summitX} cy={tr.summitZ} r={4.2} fill="#f59e0b" stroke="#ffffff" strokeWidth={1.2} />
                    </g>
                  ))}

                  {/* Organic Non-Rectangular Sea-Like Great Lakes with Golden Sandy Beaches */}
                  {miniSeaLakes.map(({ sea, polys, pier, isCold }) => (
                    <g key={`msea-${sea.id}`}>
                      <polygon
                        points={polys.beachPoints}
                        fill={isCold ? '#d6d3d1' : '#f0cf7b'}
                        stroke={isCold ? '#e2e8f0' : '#eab308'}
                        strokeWidth={2}
                        opacity={0.94}
                      />
                      <polygon
                        points={polys.waterPoints}
                        fill={isCold ? '#38bdf8' : '#0284c7'}
                        stroke="#7dd3fc"
                        strokeWidth={1.8}
                        opacity={0.94}
                      />
                      <polygon
                        points={polys.deepPoints}
                        fill={isCold ? '#0284c7' : '#0369a1'}
                        opacity={0.82}
                      />
                      <line
                        x1={pier.shoreX}
                        y1={pier.shoreZ}
                        x2={pier.tipX}
                        y2={pier.tipZ}
                        stroke="#b45309"
                        strokeWidth={5}
                        strokeLinecap="round"
                      />
                    </g>
                  ))}

                  {/* Procedural Winding Curvy Roads (drawn above sea-lakes so coastal bridges stay crisp) */}
                  {radarCells.map((cell) => (
                    <g key={`mrd-${cell.mx},${cell.mz}`} stroke="#475569" strokeWidth={12} strokeLinecap="round" fill="none">
                      {cell.roadSegs.map((s, idx) => (
                        <line key={idx} x1={s.ax} y1={s.az} x2={s.bx} y2={s.bz} />
                      ))}
                    </g>
                  ))}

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
                  {/* Small City Rivers ("Sungai Kecil") */}
                  <g fill="none" stroke="#38bdf8" strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" opacity={0.86}>
                    {miniSmallRivers.map((pts, idx) => (
                      <polyline key={`msr-${idx}`} points={pts} />
                    ))}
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

                  {/* Metropolitan High-Speed Express Loop & Underground Stations */}
                  <polygon points={expressRailPointsStr} fill="none" stroke="#10b981" strokeWidth={4} strokeDasharray="10 4" />
                  {EXPRESS_RAIL_STATIONS.map((est) => (
                    <rect
                      key={est.id}
                      x={est.x - 7.5}
                      y={est.z - 6}
                      width={15}
                      height={12}
                      rx={est.isUnderground ? 2 : 4}
                      fill={est.isUnderground ? '#064e3b' : '#059669'}
                      stroke="#34d399"
                      strokeWidth={2}
                    />
                  ))}
                  <circle cx={hud.expressTrainPos.x} cy={hud.expressTrainPos.z} r={6.5} fill="#34d399" stroke="#0f172a" strokeWidth={2} />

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

                  {/* Retail Shops (Ice Cream, Cafe, Bakso, Souvenir) + Warehouses + Agri Shops */}
                  <circle cx={17} cy={86} r={5} fill="#ec4899" stroke="#ffffff" strokeWidth={1.5} />
                  <circle cx={-17} cy={86} r={5} fill="#f59e0b" stroke="#ffffff" strokeWidth={1.5} />
                  <circle cx={56} cy={-20} r={5} fill="#ef4444" stroke="#ffffff" strokeWidth={1.5} />
                  <circle cx={56} cy={18} r={5} fill="#14b8a6" stroke="#ffffff" strokeWidth={1.5} />
                  <circle cx={CORE_AGRI_SHOP_DEF.x} cy={CORE_AGRI_SHOP_DEF.z} r={5} fill="#84cc16" stroke="#ffffff" strokeWidth={1.5} />
                  <rect x={CORE_WAREHOUSE_DEF.x - 5} y={CORE_WAREHOUSE_DEF.z - 5} width={10} height={10} rx={2} fill="#f59e0b" stroke="#ffffff" strokeWidth={1.5} />
                  {miniWarehouses.map((wh) => (
                    <rect key={`mwh-${wh.id}`} x={wh.x - 5} y={wh.z - 5} width={10} height={10} rx={2} fill="#f59e0b" stroke="#ffffff" strokeWidth={1.4} />
                  ))}
                  {miniAgriShops.map((ag) => (
                    <circle key={`mag-${ag.id}`} cx={ag.x} cy={ag.z} r={5} fill="#84cc16" stroke="#ffffff" strokeWidth={1.4} />
                  ))}

                  {/* Amusement Park (Taman Wahana Rekreasi) & Skatepark Half-Pipe */}
                  <circle cx={73} cy={81} r={9} fill="#a855f7" stroke="#fde047" strokeWidth={2} opacity={0.95} />
                  <rect x={14.5} y={66.5} width={14} height={11} rx={3} fill="#f97316" stroke="#fef08a" strokeWidth={1.8} opacity={0.96} />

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

                  {/* Active GPS Navigation Guidance Line ("Mulai Pandu" - Shortest Road-Following Route) */}
                  {navTarget && (
                    <g>
                      {navRouteStr && (
                        <>
                          <polyline
                            points={navRouteStr}
                            fill="none"
                            stroke="#06b6d4"
                            strokeWidth={11}
                            strokeOpacity={0.35}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <polyline
                            points={navRouteStr}
                            fill="none"
                            stroke="#38bdf8"
                            strokeWidth={4.8}
                            strokeDasharray="9 6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </>
                      )}
                      {navChevrons.map((ch, idx) => (
                        <g key={`nav-ch-${idx}`} transform={`translate(${ch.x}, ${ch.z}) rotate(${ch.angle})`}>
                          <polyline
                            points="-4.2,-4.2 3.2,0 -4.2,4.2"
                            fill="none"
                            stroke="#ffffff"
                            strokeWidth={2.2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </g>
                      ))}
                    </g>
                  )}

                  {/* Remote Online Players Dots on Radar Minimap */}
                  {onlinePlayers
                    .filter(
                      (p) =>
                        p.worldMode === hud.worldMode &&
                        (hud.worldMode === 'adventure_city' || p.cityId === (hud.activePersonalCity?.cityId || ''))
                    )
                    .map((p) => (
                      <circle key={p.uid} cx={p.x} cy={p.z} r={6.5} fill="#22c55e" stroke="#ffffff" strokeWidth={2} />
                    ))}
                  </g>

                  {/* Active GPS Clamped Border Arrow / Destination Pin (Rendered in Screen Space so it never clips during Heading-Up rotation) */}
                  {navTarget && (
                    isNavClamped ? (
                      <g transform={`translate(${navPinX}, ${navPinZ}) rotate(${navAngleDeg})`}>
                        <circle r={8.5} fill="#0891b2" fillOpacity={0.45} />
                        <polygon points="8,0 -5,-5.5 -2.5,0 -5,5.5" fill="#38bdf8" stroke="#ffffff" strokeWidth={1.6} />
                      </g>
                    ) : (
                      <g transform={`translate(${navPinX}, ${navPinZ})`}>
                        <circle r={11.5} fill="none" stroke="#38bdf8" strokeWidth={2.2} strokeDasharray="4 3" />
                        <circle r={6.8} fill={navTarget.color} stroke="#ffffff" strokeWidth={2} />
                      </g>
                    )
                  )}

                  {/* Player Marker & Heading Arrow (Always points straight UP / forward in Heading-Up Guidance mode) */}
                  <g transform={`translate(${px}, ${pz}) rotate(${isMinimapHeadingUp ? 0 : headingDeg.toFixed(1)})`}>
                    <polygon points="0,-10 7,7 0,3.5 -7,7" fill="#38bdf8" stroke="#0f172a" strokeWidth={1.8} />
                  </g>
                </svg>
              </div>
            </div>

            <div className="w-28 sm:w-36 flex items-center justify-between text-[9px] text-slate-200 font-mono-num px-0.5 bg-transparent border-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              <span className="truncate max-w-[78px] sm:max-w-[106px] text-cyan-300 font-semibold" title={`${hud.currentCityName} (X:${Math.round(px)} Z:${Math.round(pz)})`}>
                [{hud.currentCityCode}] {Math.round(px)},{Math.round(pz)}
              </span>
              <button
                onClick={() => engineRef.current?.toggleModal('map')}
                className="text-amber-300 hover:text-white font-bold cursor-pointer bg-transparent border-0"
              >
                PETA
              </button>
            </div>

            {/* Fullscreen & Pause Toggle Buttons directly under Top-Right Minimap */}
            <div className="w-28 sm:w-36 flex justify-end items-center gap-1 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  void handleToggleFullscreen();
                }}
                aria-label={isFullscreen ? t('Keluar Layar Penuh', 'Exit Fullscreen') : t('Layar Penuh', 'Fullscreen')}
                title={isFullscreen ? t('Keluar Layar Penuh', 'Exit Fullscreen') : t('Layar Penuh', 'Fullscreen')}
                className={`px-2 py-1 rounded-lg border-0 flex items-center justify-center cursor-pointer transition-colors drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] ${
                  isFullscreen
                    ? 'bg-sky-500/85 hover:bg-sky-400 text-slate-950'
                    : 'bg-black/50 hover:bg-black/70 text-white'
                }`}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                )}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                title={hud.paused ? t('Lanjutkan Game', 'Resume Game') : t('Jeda Permainan', 'Pause Game')}
                aria-label={hud.paused ? t('Lanjutkan Game', 'Resume Game') : t('Jeda Permainan', 'Pause Game')}
                className="px-2.5 py-1 rounded-lg bg-black/50 hover:bg-black/70 border-0 text-white flex items-center justify-center cursor-pointer transition-colors drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
              >
                {hud.paused ? (
                  <Play className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                ) : (
                  <span className="text-[11px] font-black leading-none tracking-[1.5px] text-white select-none font-mono">
                    ||
                  </span>
                )}
              </button>
            </div>

            {/* Active GPS Guidance Info under Top-Right Minimap (Compact, Borderless, Transparent) */}
            {navTarget && (
              <div className="w-28 sm:w-36 px-0.5 py-0.5 bg-transparent border-0 flex items-center justify-between gap-1 text-[9px] sm:text-[10px] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                <button
                  type="button"
                  onClick={() => {
                    setMapFocusPlace(navTarget);
                    engineRef.current?.toggleModal('map');
                  }}
                  className="flex items-center gap-1 min-w-0 text-left cursor-pointer bg-transparent border-0"
                  title={t('Lihat rute di peta layar penuh', 'View route on full-screen map')}
                >
                  <Navigation className="w-2.5 h-2.5 text-cyan-300 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate leading-tight">{navTarget.name}</div>
                    <div className="font-mono-num text-[8px] sm:text-[9px] text-cyan-300 leading-tight">
                      {Math.round(navDist)}m · {t('Pandu', 'Guide')}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveNavTarget(null);
                    engineRef.current?.showNotification(t('Panduan navigasi dihentikan.', 'Navigation guidance stopped.'));
                  }}
                  title={t('Hentikan Pandu', 'Stop Guidance')}
                  className="p-0.5 text-slate-300 hover:text-white cursor-pointer shrink-0 bg-transparent border-0"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* Live Incoming Personal City Visit Notification Banner for City Owner */}
      {authUser && incomingVisitRequests.length > 0 && (
        <Suspense fallback={null}>
          <VisitNotificationBanner
            requests={incomingVisitRequests}
            busyRequestId={visitResponseBusyId}
            isEn={isEn}
            onRespond={(reqId, decision) => void handleRespondToVisitRequest(reqId, decision)}
          />
        </Suspense>
      )}

      {/* Toast Notification Banner (Compact, Borderless, Translucent, Non-overlapping on mobile) */}
      {hud?.notification && (
        <div className="fixed top-[7.5rem] sm:top-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none bg-black/45 border-0 backdrop-blur-[2px] text-white px-3 py-1.5 rounded-lg text-[10px] sm:text-xs font-medium flex items-center gap-1.5 max-w-[calc(100vw-24px)] text-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
          <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{hud.notification}</span>
        </div>
      )}

      {/* Interactive Contextual Prompt Banner & Multi-Item (E) Dropdown Chooser */}
      {hud && hud.started && !hud.paused && hud.activeModal !== 'character' && (hud.nearbyPrompt || hud.nearbyInteractions.length > 0 || hud.fishingState !== 'idle') && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2">
          {hud.fishingState === 'waiting' && (
            <div className="bg-[#090d16]/90 border border-sky-400/40 text-sky-200 px-4 py-2 rounded-xl text-xs md:text-sm font-medium">
              {hud.inBoat
                ? t('Menunggu ikan menggigit umpan dari atas perahu... Tetap tenang.', 'Waiting for a fish to bite from the boat... Stay calm.')
                : t('Menunggu ikan menggigit umpan... Tetap tenang di tepi air.', 'Waiting for a fish to bite... Stay calm by the water.')}
            </div>
          )}

          {hud.fishingState === 'biting' && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="w-72 sm:w-80 max-w-[90vw] bg-[#090d16]/95 border border-amber-400/70 rounded-2xl p-3 shadow-2xl space-y-2.5 select-none"
            >
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-amber-300 flex items-center gap-1.5">
                  <Fish className="w-4 h-4 shrink-0" />
                  <span>
                    {hud.fishingFishSurging
                      ? t('Ikan Melawan Keras!', 'Fish Fighting Hard!')
                      : hud.fishingPullDir === 'left'
                      ? t('Senar ditarik ke Kiri', 'Line pulling Left')
                      : hud.fishingPullDir === 'right'
                      ? t('Senar ditarik ke Kanan', 'Line pulling Right')
                      : t('Ikan Menarik Umpan!', 'Fish Pulling Line!')}
                  </span>
                </span>
                <span className="font-mono-num text-cyan-300">{Math.round(hud.fishingProgress)}%</span>
              </div>

              {/* Tug-of-war reel progress bar */}
              <div className="space-y-1">
                <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden border border-white/10">
                  <div
                    className={`h-full transition-[width] duration-75 rounded-full ${
                      hud.fishingPulling ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, hud.fishingProgress))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span>{t('Tarikan Senar', 'Line Tension')}</span>
                  <span
                    className={`font-mono-num font-bold ${
                      hud.fishingTension >= 75
                        ? 'text-rose-400'
                        : hud.fishingTension >= 45
                        ? 'text-amber-300'
                        : 'text-sky-300'
                    }`}
                  >
                    {Math.round(hud.fishingTension)}%
                  </span>
                </div>
              </div>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  engineRef.current?.setFishingPullHeld(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setFishingPullHeld(false);
                }}
                onPointerCancel={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setFishingPullHeld(false);
                }}
                onLostPointerCapture={() => {
                  engineRef.current?.setFishingPullHeld(false);
                }}
                className={`w-full font-extrabold font-display px-5 py-3 rounded-xl shadow-lg text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer touch-none select-none transition-colors ${
                  hud.fishingPulling
                    ? 'bg-emerald-400 text-slate-950 ring-2 ring-emerald-200'
                    : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                }`}
              >
                <Fish className="w-4 h-4 shrink-0" />
                <span>
                  {hud.fishingPulling
                    ? t('MENARIK IKAN... TERUS TAHAN!', 'REELING IN... KEEP HOLDING!')
                    : t('TAHAN TOMBOL TARIK / TAHAN (F)', 'HOLD TO PULL / HOLD (F)')}
                </span>
              </button>
            </div>
          )}

          {hud.fishingState === 'caught' && hud.lastCaughtFish && (
            <div
              className={`bg-[#090d16]/95 rounded-2xl px-4 py-2.5 shadow-2xl flex items-center gap-3 text-xs sm:text-sm border ${
                hud.lastCaughtFish.size === 'Super Besar'
                  ? 'border-yellow-400 ring-2 ring-yellow-400/40'
                  : hud.lastCaughtFish.size === 'Jumbo'
                  ? 'border-purple-400/80'
                  : 'border-emerald-400/70'
              }`}
            >
              <span
                className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/60"
                style={{ backgroundColor: hud.lastCaughtFish.color }}
              />
              <div>
                <div
                  className={`font-bold ${
                    hud.lastCaughtFish.size === 'Super Besar'
                      ? 'text-yellow-300'
                      : hud.lastCaughtFish.size === 'Jumbo'
                      ? 'text-purple-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {hud.lastCaughtFish.size === 'Super Besar'
                    ? t('🏆 Ikan Langka Super Besar!', '🏆 Rare Giant Catch!')
                    : t('Ikan Terangkat!', 'Fish Caught!')}{' '}
                  · {hud.lastCaughtFish.name}
                </div>
                <div className="text-[11px] text-slate-300 font-mono-num">
                  {hud.lastCaughtFish.size}
                  {hud.lastCaughtFish.size === 'Super Besar'
                    ? t(' (Seukuran Orang)', ' (Human-Sized)')
                    : hud.lastCaughtFish.size === 'Jumbo'
                    ? t(' (~½ Orang)', ' (~½ Person)')
                    : ''}{' '}
                  · {hud.lastCaughtFish.weight} kg · {hud.lastCaughtFish.price}$T
                </div>
              </div>
            </div>
          )}

          {/* Multi-Item Interaction Dropdown (Up to 3 Nearest Items) */}
          {hud.fishingState === 'idle' && hud.interactionMenuOpen && hud.nearbyInteractions.length > 1 && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              className="w-72 max-w-[88vw] max-h-[calc(100dvh-96px)] overflow-y-auto touch-pan-y overscroll-contain settings-scroll bg-[#090d16]/95 border border-amber-400/60 rounded-xl p-2 shadow-2xl space-y-1"
            >
              <div className="flex items-center justify-between px-2 py-1 border-b border-white/10 text-[11px]">
                <span className="font-bold text-amber-300">
                  {t('Pilih Interaksi Terdekat (1-3)', 'Choose Nearby Action (1-3)')}
                </span>
                <button
                  onClick={() => engineRef.current?.closeInteractionMenu()}
                  className="p-0.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {hud.nearbyInteractions.slice(0, 3).map((opt, idx) => (
                <button
                  key={opt.id}
                  onClick={() => engineRef.current?.executeNearbyInteraction(opt.id)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-900/90 hover:bg-amber-400 hover:text-slate-950 text-white text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer text-left group"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded bg-amber-400/20 group-hover:bg-slate-950/20 text-amber-300 group-hover:text-slate-950 font-mono-num font-bold text-[11px] flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="truncate">{opt.label}</span>
                  </span>
                  <span className="text-[10px] font-mono-num text-slate-400 group-hover:text-slate-900 shrink-0">
                    {opt.distance.toFixed(1)}m
                  </span>
                </button>
              ))}
            </div>
          )}

          {hud.fishingState === 'idle' && (hud.nearbyPrompt || hud.nearbyInteractions.length > 0) && (
            <button
              onClick={() => engineRef.current?.triggerPrimaryInteract()}
              className="bg-[#090d16]/90 hover:bg-[#1e293b] border border-amber-400/50 text-white px-4 py-2 rounded-xl text-xs md:text-sm font-medium transition-colors cursor-pointer flex items-center gap-2"
            >
              <span>
                {hud.nearbyInteractions.length > 1
                  ? t(
                      `${hud.nearbyInteractions.length} Pilihan Interaksi Dekat · Tekan (E) untuk Memilih`,
                      `${hud.nearbyInteractions.length} Nearby Actions · Press (E) to Choose`
                    )
                  : hud.nearbyPrompt || hud.nearbyInteractions[0]?.label}
              </span>
              {hud.nearbyInteractions.length > 1 && (
                <ChevronUp
                  className={`w-4 h-4 text-amber-400 transition-transform ${hud.interactionMenuOpen ? 'rotate-180' : ''}`}
                />
              )}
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
            className="fixed bottom-5 left-5 z-20 w-28 h-28 rounded-full bg-[#090d16]/75 border-2 border-white/20 flex items-center justify-center touch-none"
          >
            <div
              style={{
                transform: `translate3d(${joyKnob.x}px, ${joyKnob.y}px, 0)`,
              }}
              className="w-11 h-11 rounded-full bg-amber-400/90 shadow-md pointer-events-none"
            />
          </div>

          {/* Right Touch Action Buttons (Walking, Driving, or Train Mode) */}
          <div className="fixed bottom-5 right-5 z-20 flex flex-col items-end gap-2">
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

              {hud.inExpressTrain && (
                <>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      engineRef.current?.toggleExpressTrainSpeedBoost();
                    }}
                    className={`px-3.5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md ${
                      hud.expressTrainSpeedBoost ? 'bg-emerald-400 text-slate-950' : 'bg-slate-800 text-white border border-white/20'
                    }`}
                  >
                    <Zap className="w-4 h-4" />
                    <span>{hud.expressTrainSpeedBoost ? 'Turbo 245' : 'Percepat'}</span>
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
                      : hud.activeParkRide === 'giant_slide'
                      ? 'Perosotan'
                      : hud.activeParkRide === 'halfpipe'
                      ? 'Half-Pipe'
                      : 'Bianglala'}{' '}
                    (E)
                  </span>
                </button>
              )}

              {!hud.inTrain && !hud.inExpressTrain && !hud.inCableCar && !hud.inFerrisWheel && !hud.activeParkRide && hud.inBus && (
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

              {!hud.inTrain && !hud.inExpressTrain && !hud.inCableCar && !hud.inFerrisWheel && !hud.activeParkRide && (hud.canFish || hud.fishingState !== 'idle') && (!hud.inVehicle || hud.inBoat) && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (hud.fishingState === 'biting') {
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      engineRef.current?.setFishingPullHeld(true);
                    } else {
                      engineRef.current?.triggerFishingAction();
                    }
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    if (hud.fishingState === 'biting') {
                      engineRef.current?.setFishingPullHeld(false);
                    }
                  }}
                  onPointerCancel={(e) => {
                    e.stopPropagation();
                    engineRef.current?.setFishingPullHeld(false);
                  }}
                  onLostPointerCapture={() => {
                    engineRef.current?.setFishingPullHeld(false);
                  }}
                  className={`px-3.5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md touch-none select-none ${
                    hud.fishingState === 'biting'
                      ? hud.fishingPulling
                        ? 'bg-emerald-400 text-slate-950 ring-2 ring-emerald-200'
                        : 'bg-amber-400 text-slate-950'
                      : 'bg-sky-500 active:bg-sky-400 text-slate-950'
                  }`}
                >
                  <Fish className="w-4 h-4" />
                  <span>
                    {hud.fishingState === 'biting'
                      ? hud.fishingPulling
                        ? t('Menarik...', 'Pulling...')
                        : t('Tahan Tarik', 'Hold Pull')
                      : hud.fishingState === 'waiting'
                      ? t('Batal', 'Cancel')
                      : hud.fishingState === 'caught'
                      ? t('Simpan', 'Stow')
                      : t('Pancing (F)', 'Fish (F)')}
                  </span>
                </button>
              )}

              {!hud.inTrain && !hud.inExpressTrain && !hud.inCableCar && !hud.inFerrisWheel && !hud.activeParkRide && (hud.canEnterVehicle || hud.nearbyPrompt || hud.nearbyInteractions.length > 0) && (
                <button
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    engineRef.current?.triggerPrimaryInteract();
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-amber-400 active:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md"
                >
                  <Car className="w-4 h-4" />
                  <span>
                    {hud.nearbyInteractions.length > 1
                      ? t(`Pilih (${hud.nearbyInteractions.length}) (E)`, `Choose (${hud.nearbyInteractions.length}) (E)`)
                      : hud.inVehicle
                      ? t('Keluar (E)', 'Exit (E)')
                      : t('Interaksi (E)', 'Interact (E)')}
                  </span>
                  {hud.nearbyInteractions.length > 1 && (
                    <ChevronUp className={`w-3.5 h-3.5 transition-transform ${hud.interactionMenuOpen ? 'rotate-180' : ''}`} />
                  )}
                </button>
              )}
            </div>

            {!hud.inTrain && !hud.inExpressTrain && !hud.inCableCar && !hud.inFerrisWheel && !hud.activeParkRide && !hud.inVehicle ? (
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
            ) : hud.inVehicle && hud.ridingDriverName ? (
              <div className="px-3 py-2 rounded-xl bg-[#090d16]/90 border border-amber-400/40 text-amber-200 text-[11px] font-semibold shadow-lg">
                {t(`Supir: ${hud.ridingDriverName} · Tekan Keluar (E) untuk turun`, `Driver: ${hud.ridingDriverName} · Press Exit (E) to dismount`)}
              </div>
            ) : hud.inVehicle && hud.inHelicopter ? (
              <div className="flex flex-col items-end gap-2">
                <div className="flex items-center gap-2">
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (engineRef.current) engineRef.current.input.descend = true;
                    }}
                    onPointerUp={() => {
                      if (engineRef.current) engineRef.current.input.descend = false;
                    }}
                    onPointerLeave={() => {
                      if (engineRef.current) engineRef.current.input.descend = false;
                    }}
                    className="w-20 h-11 rounded-xl bg-amber-500 active:bg-amber-400 text-slate-950 text-xs font-bold"
                  >
                    {t('▼ TURUN', '▼ DOWN')}
                  </button>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (engineRef.current) engineRef.current.input.ascend = true;
                    }}
                    onPointerUp={() => {
                      if (engineRef.current) engineRef.current.input.ascend = false;
                    }}
                    onPointerLeave={() => {
                      if (engineRef.current) engineRef.current.input.ascend = false;
                    }}
                    className="w-20 h-11 rounded-xl bg-sky-500 active:bg-sky-400 text-slate-950 text-xs font-bold"
                  >
                    {t('▲ NAIK', '▲ UP')}
                  </button>
                </div>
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
                      if (engineRef.current) engineRef.current.input.forward = -1;
                    }}
                    onPointerUp={() => {
                      if (engineRef.current) engineRef.current.input.forward = 0;
                    }}
                    onPointerLeave={() => {
                      if (engineRef.current) engineRef.current.input.forward = 0;
                    }}
                    className="w-16 h-12 rounded-xl bg-red-500 active:bg-red-400 text-white text-[11px] font-bold"
                  >
                    {t('MUNDUR', 'BACK')}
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
                    {t('MAJU', 'FLY')}
                  </button>
                </div>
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
                  {t('REM/R', 'BRK/R')}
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

      {/* Modal: Full-Screen Interactive Zoom & Pan World Map with "Mulai Pandu" Navigation */}
      {hud && hud.activeModal === 'map' && (
        <Suspense fallback={null}>
          <WorldMapModal
            hud={hud}
            onlinePlayers={onlinePlayers}
            language={language}
            initialFocusPlace={mapFocusPlace}
            activeNavTarget={activeNavTarget}
            onStartNavigation={handleStartNavigation}
            onStopNavigation={handleStopNavigation}
            onToggleCourierJob={() => engineRef.current?.toggleCourierJob()}
            onToggleMissions={() => engineRef.current?.toggleMissions()}
            onClose={() => {
              setMapFocusPlace(null);
              engineRef.current?.toggleModal('none');
            }}
          />
        </Suspense>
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
                      <div className="font-semibold text-white flex items-center gap-2 flex-wrap">
                        <span>{item.name}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                            item.size === 'Super Besar'
                              ? 'bg-yellow-500/20 border-yellow-400/60 text-yellow-300'
                              : item.size === 'Jumbo'
                              ? 'bg-purple-500/20 border-purple-400/50 text-purple-300'
                              : 'bg-cyan-500/20 border-cyan-400/40 text-cyan-300'
                          }`}
                        >
                          {item.size || 'Sedang'}
                          {item.size === 'Super Besar' ? ' · Langka' : item.size === 'Jumbo' ? ' · ~½ Orang' : ''}
                        </span>
                      </div>
                      <div className="text-slate-400">
                        Kelangkaan: {item.rarity} · Berat: {item.weight} kg
                      </div>
                    </div>
                    <div className="font-mono-num font-bold text-emerald-400">{item.price}$T</div>
                  </div>
                ))}
              </div>
            )}

            <div className="text-xs text-slate-400 border-t border-white/10 pt-3 flex items-center justify-between">
              <span>Jual ikan di Toko Ikan (maks 2 per kota · lihat harga lengkap di toko)</span>
              <span className="font-mono-num text-white font-semibold">
                Total Nilai: {hud.inventory.reduce((s, f) => s + f.price, 0)}$T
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
                  <span className="text-slate-300">Saldo Dompet (TAR):</span>
                  <span className="font-mono-num font-bold text-emerald-400 text-sm">{hud.money}$T</span>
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
                  Jual Semua Ikan ({hud.inventory.length}) · +{totalSellValue}$T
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
                          <div className="font-semibold text-white flex items-center gap-2 flex-wrap">
                            <span>{item.name}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                item.size === 'Super Besar'
                                  ? 'bg-yellow-500/20 border-yellow-400/60 text-yellow-300'
                                  : item.size === 'Jumbo'
                                  ? 'bg-purple-500/20 border-purple-400/50 text-purple-300'
                                  : 'bg-cyan-500/20 border-cyan-400/40 text-cyan-300'
                              }`}
                            >
                              {item.size || 'Sedang'}
                              {item.size === 'Super Besar' ? ' · Langka' : item.size === 'Jumbo' ? ' · ~½ Orang' : ''}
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
                          Jual +{item.price}$T
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Buy Fresh Fish Directly (Helps Fresh Fish Courier Orders) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-emerald-300 uppercase tracking-wider">
                    Beli Ikan Segar (Cocok untuk Pesanan Kurir Ikan)
                  </h3>
                  {hud.activeCourierJob?.jobKind === 'fresh_fish' && !hud.activeCourierJob.pickedUp && (
                    <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-[10px] font-bold">
                      Order Aktif: Ikan {hud.activeCourierJob.requiredFishRarity}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {FISH_CATALOG.map((fish) => {
                    const buyPrice = Math.max(10, Math.round(fish.price * 1.18));
                    const canAfford = hud.money >= buyPrice;
                    const matchesOrder =
                      hud.activeCourierJob?.jobKind === 'fresh_fish' &&
                      !hud.activeCourierJob.pickedUp &&
                      fish.rarity === hud.activeCourierJob.requiredFishRarity;
                    return (
                      <div
                        key={`buy-${fish.name}`}
                        className={`bg-[#090d16] rounded-xl p-2.5 border flex flex-col justify-between gap-2 text-xs ${
                          matchesOrder ? 'border-cyan-400 ring-1 ring-cyan-400/40' : 'border-white/10'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-white truncate">{fish.name}</span>
                            {matchesOrder && (
                              <span className="px-1.5 py-0.5 rounded bg-cyan-400 text-slate-950 font-extrabold text-[9px] shrink-0">
                                ORDER
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {fish.rarity} · Ukuran Sedang
                          </div>
                        </div>
                        <button
                          onClick={() => engineRef.current?.buyFreshFish(fish.rarity, 'Sedang')}
                          disabled={!canAfford}
                          className={`w-full py-1.5 rounded-lg font-bold text-[11px] transition-colors ${
                            canAfford
                              ? matchesOrder
                                ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer'
                                : 'bg-slate-800 hover:bg-slate-700 text-emerald-300 cursor-pointer'
                              : 'bg-slate-900 text-slate-600 cursor-not-allowed'
                          }`}
                        >
                          {canAfford ? `Beli ${buyPrice}$T` : `Kurang (${buyPrice}$T)`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Full 5x7 Size-Tier Price List */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-cyan-300 uppercase tracking-wider">
                  Daftar Harga Jual Ikan (Kecil → Jumbo ~½ Orang → Super Besar Langka)
                </h3>
                <div className="overflow-x-auto bg-[#090d16] border border-white/10 rounded-xl">
                  <table className="w-full text-[11px] text-left">
                    <thead>
                      <tr className="border-b border-white/10 text-slate-400">
                        <th className="py-2 px-2.5 font-semibold">Jenis Ikan</th>
                        {FISH_SIZE_TIERS.map((tier) => (
                          <th
                            key={tier.size}
                            className={`py-2 px-2 text-right font-semibold whitespace-nowrap ${
                              tier.size === 'Super Besar'
                                ? 'text-yellow-300'
                                : tier.size === 'Jumbo'
                                ? 'text-purple-300'
                                : ''
                            }`}
                          >
                            <div>{tier.size}</div>
                            {tier.sizeHint && (
                              <div className="text-[9px] font-normal opacity-80">{tier.sizeHint}</div>
                            )}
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
                            <td
                              key={tier.size}
                              className={`py-2 px-2 text-right font-mono-num font-bold ${
                                tier.size === 'Super Besar'
                                  ? 'text-yellow-300'
                                  : tier.size === 'Jumbo'
                                  ? 'text-purple-300'
                                  : 'text-emerald-400'
                              }`}
                            >
                              {getFishSizePrice(fish.price, tier.size)}$T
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[65vh] overflow-y-auto pr-1">
              {(Object.keys(VEHICLE_SPECS) as VehicleType[]).map((vKey) => {
                const spec = VEHICLE_SPECS[vKey];
                const isFree = spec.price === 0;
                const isOwned = hud.ownedVehicles.includes(vKey) || isFree;
                const maxPass = spec.maxPassengers ?? 0;
                return (
                  <div
                    key={spec.id}
                    className="bg-[#090d16] border border-white/10 rounded-xl p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-sm text-white">{spec.name}</div>
                        {spec.tierLabel && (
                          <span
                            className="shrink-0 px-2 py-0.5 rounded text-[10px] font-bold tracking-wide text-slate-950 uppercase"
                            style={{ backgroundColor: spec.tierBadgeColor || '#38bdf8' }}
                          >
                            {spec.tierLabel}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 mt-1 font-mono-num flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span>Kecepatan Maks: {spec.maxSpeed} KM/H</span>
                        {maxPass > 0 && (
                          <span className="text-sky-300 font-semibold">
                            👥 Kapasitas: {maxPass + 1} User (Supir + {maxPass} Bonceng)
                          </span>
                        )}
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
                      {isOwned
                        ? 'Panggil Kendaraan (Gratis)'
                        : `Beli & Panggil (${spec.price}$T) · Berbayar`}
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
                  <span>Saldo Dompet Kamu (TAR)</span>
                </span>
                <span className="font-mono-num font-bold text-emerald-400 text-sm">{hud.money}$T</span>
              </div>

              {(hud.activeCourierJob?.jobKind === 'food_shop' || hud.activeCourierJob?.jobKind === 'farm_supply') &&
                !hud.activeCourierJob.pickedUp && (
                <div className="bg-pink-500/15 border border-pink-400/45 rounded-xl px-3.5 py-2.5 text-xs text-pink-100">
                  <div className="font-bold text-pink-300">
                    Order Kurir Aktif: Beli {hud.activeCourierJob.requiredItemName} (+{hud.activeCourierJob.reward}$T)
                  </div>
                  <div className="text-[11px] text-pink-200/80 mt-0.5">
                    {hud.activeCourierJob.jobKind === 'farm_supply'
                      ? 'Beli barang yang cocok lalu antarkan ke lokasi Perkebunan tujuan!'
                      : 'Boleh dibeli di kedai mana saja yang menyediakan menu sesuai pesanan!'}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[52vh] overflow-y-auto pr-0.5">
                {shop.items.map((item) => {
                  const canAfford = hud.money >= item.price;
                  const isAgriCargo = item.id === 'ag_fertilizer' || item.id === 'ag_seeds';
                  const refillsStamina =
                    item.id !== 'sv_plush' && item.id !== 'st_shield' && item.id !== 'st_turbo' && item.id !== 'ag_shield' && !isAgriCargo;
                  const matchesOrder =
                    (hud.activeCourierJob?.jobKind === 'food_shop' || hud.activeCourierJob?.jobKind === 'farm_supply') &&
                    !hud.activeCourierJob.pickedUp &&
                    Boolean(item.matchTag && item.matchTag === hud.activeCourierJob.requiredItemTag);
                  return (
                    <div
                      key={item.id}
                      className={`bg-[#090d16] rounded-xl p-3.5 flex flex-col justify-between gap-3 border ${
                        matchesOrder
                          ? 'border-pink-400 ring-1 ring-pink-400/40'
                          : 'border-white/10'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xl">{item.emoji}</span>
                            <div className="font-bold text-sm text-white leading-tight">{item.name}</div>
                          </div>
                          {matchesOrder && (
                            <span className="px-1.5 py-0.5 rounded bg-pink-400 text-slate-950 font-extrabold text-[9px] shrink-0">
                              COCOK ORDER!
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">{item.description}</p>
                        {isAgriCargo && (
                          <div className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-lime-500/15 border border-lime-400/30 text-[10px] font-semibold text-lime-300">
                            <Package className="w-3 h-3 shrink-0" />
                            <span>{t('Muatan Suplai Tani · Disimpan di Tas', 'Farm Supply Cargo · Stored in Bag')}</span>
                          </div>
                        )}
                        {refillsStamina && (
                          <div className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-semibold text-emerald-300">
                            <Zap className="w-3 h-3 shrink-0" />
                            <span>{t('Stamina 100% · Tahan 5 Hari', 'Stamina 100% · Lasts 5 Days')}</span>
                          </div>
                        )}
                      </div>
                      <button
                        onClick={() => engineRef.current?.buyRetailItem(shop.id, item.id)}
                        disabled={!canAfford}
                        className={`w-full py-2 rounded-lg text-xs font-bold transition-colors ${
                          canAfford
                            ? matchesOrder
                              ? 'bg-pink-400 hover:bg-pink-300 text-slate-950 cursor-pointer'
                              : 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {canAfford
                          ? matchesOrder
                            ? t(`Beli Pesanan (${item.price}$T)`, `Buy Order (${item.price}$T)`)
                            : refillsStamina
                              ? t(`Beli & Makan (${item.price}$T)`, `Buy & Eat (${item.price}$T)`)
                              : t(`Beli Sekarang (${item.price}$T)`, `Buy Now (${item.price}$T)`)
                          : t(`Uang Kurang (${item.price}$T)`, `Not Enough (${item.price}$T)`)}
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
                    <h2 className="text-lg font-bold font-display text-white">{t('Lift', 'Elevator')} · {elev.buildingName}</h2>
                    <p className="text-xs text-slate-400">{t('Pilih lantai tujuan atau naik ke Atap Gedung Panorama', 'Select a destination floor or head to the Panoramic Rooftop')}</p>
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
                          {fl.isRooftop ? <Eye className="w-4 h-4" /> : `${isEn ? 'F' : 'L'}${idx + 1}`}
                        </span>
                        <div>
                          <div className="font-bold text-sm leading-tight">{fl.label}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {fl.isRooftop
                              ? t('Dek Observasi Terbuka · Pemandangan Kota 360°', 'Open Observation Deck · 360° City Panorama')
                              : idx === 0
                              ? t('Akses Lobi & Jalan Utama', 'Lobby & Main Street Access')
                              : t('Ruang Kamar & Tempat Tidur', 'Guest Room & Sleep Bed')}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold shrink-0">
                        {isCurrent ? t('Di Sini', 'Here') : t('Naik →', 'Go →')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal: Bus Transport Mode (Terminal & Halte Bus Jumpto + World Map Fast Travel) */}
      {hud && hud.activeModal === 'bus_transport' && (() => {
        if (busTransportView === 'map') {
          return (
            <Suspense fallback={null}>
              <WorldMapModal
                hud={hud}
                onlinePlayers={onlinePlayers}
                language={language}
                initialFocusPlace={null}
                activeNavTarget={activeNavTarget}
                busTransportMode
                onBusDepart={(dest) => {
                  setBusTransportView('list');
                  engineRef.current?.teleportBusToDestination(dest);
                }}
                onSwitchToBusList={() => setBusTransportView('list')}
                onStartNavigation={(target) => {
                  setActiveNavTarget(target);
                  setMapFocusPlace(target);
                }}
                onStopNavigation={() => {
                  setActiveNavTarget(null);
                  setMapFocusPlace(null);
                }}
                onToggleCourierJob={() => engineRef.current?.toggleCourierJob()}
                onToggleMissions={() => engineRef.current?.toggleMissions()}
                onClose={() => {
                  setBusTransportView('list');
                  engineRef.current?.toggleModal('none');
                }}
              />
            </Suspense>
          );
        }

        const destinations = hud.busDestinations.length ? hud.busDestinations : CORE_BUS_DESTINATIONS;
        const selectedDest = destinations.find((d) => d.id === selectedBusDestId) || destinations[0];
        const distMeters = selectedDest
          ? Math.round(Math.hypot(selectedDest.x - hud.playerPos.x, selectedDest.z - hud.playerPos.z))
          : 0;
        const categoryLabels: Record<string, string> = isEn
          ? {
              terminal: 'Bus Terminal / City Center',
              danau: 'Lake Recreation & Pier',
              wahana: 'Amusement Park Rides',
              kedai: 'Shops, Cafes & Food Stalls',
              belanja: 'Mall, Hotel & Retail',
              stasiun: 'Train / Sky Monorail Station',
              layanan: 'Workshop & City Services',
              kemah: 'Riverside Camping Ground',
              taman: 'Sakura Blossom Park',
            }
          : {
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
          <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-3 sm:p-4">
            <div className="bg-[#0f172a] border border-cyan-400/30 rounded-2xl max-w-md w-full max-h-[calc(100dvh-24px)] overflow-y-auto overscroll-contain touch-pan-y p-4 sm:p-5 space-y-3.5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0">
                    <Bus className="w-5 h-5 text-cyan-400" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold font-display text-white">{t('Mode Transport Bus', 'Bus Transport Mode')}</h2>
                    <p className="text-xs text-slate-400">
                      {t('Posisi:', 'Location:')} <strong className="text-cyan-300">[{hud.currentCityCode}]</strong> {hud.currentCityName}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setBusTransportView('list');
                    engineRef.current?.toggleModal('none');
                  }}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Mode Switcher: Stop List vs Interactive World Map for Faraway Cities */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setBusTransportView('list')}
                  className="py-2 px-3 rounded-xl bg-cyan-500/20 border border-cyan-400/60 text-cyan-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-cyan-300" />
                  <span>{t('Daftar Halte', 'Stop List')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBusTransportView('map')}
                  className="py-2 px-3 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/50 text-indigo-100 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Globe className="w-3.5 h-3.5 text-cyan-300" />
                  <span>{t('Peta Dunia (Kota Jauh)', 'World Map (Far Cities)')}</span>
                </button>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-300">
                  {t('Pilih Kota / Tempat Tujuan (Kode Kota & Lokasi):', 'Choose Destination City / Stop (City Code & Place):')}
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
                    <span>{categoryLabels[selectedDest.category] || t('Halte Bus', 'Bus Stop')}</span>
                    <span className="text-slate-500 font-mono-num">
                      {selectedDest.cityName}
                    </span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setBusTransportView('map')}
                className="w-full py-2 px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/30 text-cyan-200 text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <span className="flex items-center gap-2">
                  <MapIcon className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>{t('Ingin ke kota lain yang jauh? Pilih langsung di Peta Dunia', 'Going to a distant city? Pick directly on World Map')}</span>
                </span>
                <span className="text-[11px] font-bold text-cyan-300 shrink-0">{t('Buka →', 'Open →')}</span>
              </button>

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
                      ? t(`Berangkat Otomatis (${TRANSIT_FARES.bus}$T)`, `Auto Depart (${TRANSIT_FARES.bus}$T)`)
                      : t(`Saldo Kurang (Tarif ${TRANSIT_FARES.bus}$T)`, `Insufficient Funds (${TRANSIT_FARES.bus}$T)`)}
                  </span>
                </button>
                <button
                  onClick={() => {
                    setBusTransportView('list');
                    engineRef.current?.toggleModal('none');
                  }}
                  className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs cursor-pointer"
                >
                  {t('Tutup', 'Close')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Full-Body 3D Character Creator & Modular Asset Studio (KobiCraft 3D / caract2) */}
      {hud && hud.activeModal === 'character' && (
        <Suspense fallback={null}>
          <CharacterCreatorStudio
            config={hud.characterConfig}
            authUser={authUser}
            onChangeConfig={(next) => engineRef.current?.loadCharacterConfiguration(next)}
            onClose={() => engineRef.current?.toggleModal('none')}
          />
        </Suspense>
      )}

      {/* Modal: Controls Guide */}
      {hud && hud.activeModal === 'controls' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-[#0f172a] border border-white/15 rounded-2xl max-w-lg w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 shrink-0">
              <h2 className="text-lg font-bold font-display text-white">
                {t('Panduan Kontrol PC & Mobile', 'PC & Mobile Controls Guide')}
              </h2>
              <button
                onClick={() => engineRef.current?.toggleModal('none')}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 pt-4 overflow-y-auto settings-scroll touch-pan-y">
            {isEn ? (
              <div className="space-y-2.5 text-xs text-slate-300">
                <p><strong className="text-white">W, A, S, D / Arrows:</strong> Walk (including house stairs), Drive (automatic headlights at night, red brake lights, & amber turn signals), or accelerate the City Train.</p>
                <p><strong className="text-white">Space:</strong> Jump (on foot) / Handbrake (driving).</p>
                <p><strong className="text-white">Shift:</strong> Sprint faster.</p>
                <p><strong className="text-white">E (Interact):</strong> Enter/Exit Vehicles, Sit on Sakura Park Benches, Open Shops, Ride Amusement Park Rides ({TRANSIT_FARES.park_ride}$T), Train ({TRANSIT_FARES.train}$T), Sky Monorail ({TRANSIT_FARES.cable_car}$T), or Bus ({TRANSIT_FARES.bus}$T).</p>
                <p><strong className="text-white">F (Fish) & Fish Market:</strong> Catch random fish (Small to Giant) and sell them at Fish Market stalls in any city.</p>
                <p><strong className="text-white">Camping & Sakura Park:</strong> Cross the East wooden bridge (Z: 82) for Riverside Camping, or cycle through the blooming Sakura Blossom Park.</p>
                <p><strong className="text-white">Helicopter (Helipad Kota Utama):</strong> Buy (3500$T) at Helipad (-86, 62) or Showroom. Hold <strong className="text-sky-300">Space / R</strong> to ascend, <strong className="text-amber-300">Shift / Q</strong> to descend, <strong className="text-white">W/A/S/D</strong> to fly anywhere, and press <strong className="text-white">E</strong> when close to the ground to exit.</p>
                <p><strong className="text-white">C / V / M / Drag Screen:</strong> Switch Camera (C), Hide Character / First-Person POV Cockpit (V), World Map & Quests (M), Rotate Camera 360° (also look left/right inside Ferris Wheel cabin).</p>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs text-slate-300">
                <p><strong className="text-white">W, A, S, D / Panah:</strong> Berjalan (termasuk naik tangga dalam rumah), Mengemudi (lampu depan otomatis malam, lampu rem merah, & sein kuning saat belok), atau menengok kanan-kiri saat naik Bianglala</p>
                <p><strong className="text-white">Spasi (Space):</strong> Melompat (Saat jalan kaki) / Rem Tangan (Saat mengemudi) / Naik Terbang (Helikopter)</p>
                <p><strong className="text-white">Shift:</strong> Berlari Cepat (Sprint) / Turun Terbang (Helikopter)</p>
                <p><strong className="text-white">Helikopter VIP (Helipad -86, 62):</strong> Beli seharga 3500$T di Helipad atau Showroom. Tahan <strong className="text-sky-300">Space / R</strong> untuk naik, <strong className="text-amber-300">Shift / Q</strong> untuk turun, <strong className="text-white">W/A/S/D</strong> terbang bebas keliling peta, lalu tekan <strong className="text-white">E</strong> saat rendah untuk keluar.</p>
                <p><strong className="text-white">E (Interaksi):</strong> Masuk/Keluar Kendaraan, Duduk di Bangku Taman Sakura, Buka Toko Ikan, Naik Wahana Bermain ({TRANSIT_FARES.park_ride}$T), Kereta ({TRANSIT_FARES.train}$T), KRL Gantung ({TRANSIT_FARES.cable_car}$T), atau Bus ({TRANSIT_FARES.bus}$T). Mobil, motor, sepeda & perahu gratis dan otomatis kembali ke posisi awal bila ditinggal 30 detik!</p>
                <p><strong className="text-white">F (Mancing) & Toko Ikan:</strong> Memancing ikan acak (Kecil, Jumbo ~½ orang, hingga Super Besar langka seukuran orang!) lalu jual di maksimal 2 Toko Ikan di setiap kota.</p>
                <p><strong className="text-white">Kemah Sungai & Taman Bunga Sakura:</strong> Seberangi jembatan kayu Timur (Z: 82) menuju 5 Tenda Kemah & Api Unggun di tepi sungai, atau bersepeda santai di jalur Taman Bunga Sakura.</p>
                <p><strong className="text-white">C / V / M / Drag Layar:</strong> Ganti Sudut Kamera (C), Hide Karakter / Mode POV Kokpit Stang & Stir (V), Peta Dunia & Misi (M), Putar Kamera 360 Derajat.</p>
              </div>
            )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Settings, Language, Menu Toggles & Save Reset */}
      {hud && hud.activeModal === 'settings' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-[#0f172a] border border-white/15 rounded-2xl max-w-md w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 shrink-0">
              <h2 className="text-lg font-bold font-display text-white">{t('Menu & Pengaturan', 'Menu & Settings')}</h2>
              <button
                onClick={() => engineRef.current?.toggleModal('none')}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 pt-4 overflow-y-scroll settings-scroll touch-pan-y space-y-3 text-xs">
              {/* Overhead Character Username (Globally Unique on Server) */}
              <div className="bg-[#090d16] p-3.5 rounded-xl border border-indigo-400/35 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-white font-semibold flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-indigo-400" />
                      <span>{t('Username Karakter (Nama di Atas Kepala)', 'Character Username (Overhead Name)')}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {t(
                        'Bebas huruf & angka (3–24 karakter), harus unik dan tidak boleh sama dengan pemain lain di server.',
                        'Letters & numbers allowed (3–24 chars), must be unique across all players on the server.'
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={usernameDraft}
                    maxLength={24}
                    disabled={usernameSaving}
                    onChange={(e) => {
                      setUsernameDraft(e.target.value);
                      if (usernameFeedback) setUsernameFeedback(null);
                    }}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSaveUsername();
                      }
                    }}
                    placeholder={t('Contoh: RajaKota99', 'Example: CityKing99')}
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs font-semibold placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
                    aria-label={t('Username Karakter', 'Character Username')}
                  />
                  <button
                    onClick={() => void handleSaveUsername()}
                    disabled={usernameSaving || !usernameDraft.trim()}
                    className="px-3.5 py-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white font-bold cursor-pointer shrink-0 transition-colors"
                  >
                    {usernameSaving ? t('Mengecek...', 'Checking...') : t('Simpan', 'Save')}
                  </button>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    {t('Nama aktif:', 'Active name:')}{' '}
                    <strong className="text-slate-200">{currentOverheadUsername}</strong>
                  </span>
                  <span className="tabular-nums">{usernameDraft.trim().length}/24</span>
                </div>

                {usernameFeedback && (
                  <div
                    className={`flex items-start gap-1.5 text-[11px] px-2.5 py-2 rounded-lg border ${
                      usernameFeedback.type === 'error'
                        ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                        : usernameFeedback.type === 'success'
                          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                          : 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                    }`}
                  >
                    {usernameFeedback.type === 'error' ? (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-300" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-300" />
                    )}
                    <span>{usernameFeedback.text}</span>
                  </div>
                )}
              </div>

              {/* Quick Full-Screen Interactive Map & Navigation Launcher */}
              <div className="flex items-center justify-between bg-[#090d16] p-3 rounded-xl border border-emerald-400/35">
                <div>
                  <div className="text-white font-semibold flex items-center gap-1.5">
                    <MapIcon className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{t('Peta Dunia Layar Penuh & Navigasi', 'Full-Screen World Map & GPS')}</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {t('Zoom, geser peta, pilih tujuan & mulai pandu arah', 'Zoom, pan map, pick destination & start guidance')}
                  </div>
                </div>
                <button
                  onClick={() => engineRef.current?.toggleModal('map')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer shrink-0 transition-colors"
                >
                  {t('Buka Peta', 'Open Map')}
                </button>
              </div>

              {/* System Language Selector (Updates UI + all 3D public signboards live!) */}
              <div className="flex items-center justify-between bg-[#090d16] p-3 rounded-xl border border-cyan-400/30">
                <div>
                  <div className="text-white font-semibold flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{t('Bahasa Sistem & Papan Kota', 'System & City Sign Language')}</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {t('Ubah bahasa antarmuka & papan nama tempat umum', 'Switch UI & all 3D public place signboards')}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {(['id', 'en'] as const).map((langOpt) => (
                    <button
                      key={langOpt}
                      onClick={() => handleLanguageChange(langOpt)}
                      className={`px-2.5 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
                        language === langOpt
                          ? 'bg-cyan-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {langOpt === 'id' ? 'Indonesia' : 'English'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between bg-[#090d16] p-3 rounded-xl border border-white/10">
                <div>
                  <div className="text-white font-semibold">{t('Toggle Job Kurir / Driver', 'Courier / Driver Job')}</div>
                  <div className="text-[11px] text-slate-400">{t('Ambil pekerjaan antar barang lintas kota', 'Deliver packages across cities for cash')}</div>
                </div>
                <button
                  onClick={() => engineRef.current?.toggleCourierJob()}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                    hud.courierJobActive ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {hud.courierJobActive ? t('Aktif', 'Active') : t('Nonaktif', 'Off')}
                </button>
              </div>

              <div className="flex items-center justify-between bg-[#090d16] p-3 rounded-xl border border-white/10">
                <div>
                  <div className="text-white font-semibold">{t('Toggle Misi Petualangan', 'Adventure Quests')}</div>
                  <div className="text-[11px] text-slate-400">{t('Aktifkan atau jeda daftar misi kota', 'Enable or pause city quest tracking')}</div>
                </div>
                <button
                  onClick={() => engineRef.current?.toggleMissions()}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                    hud.missionsActive ? 'bg-amber-400 text-slate-950' : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {hud.missionsActive ? t('Aktif', 'Active') : t('Nonaktif', 'Off')}
                </button>
              </div>
              <div className="flex items-center justify-between bg-[#090d16] p-3 rounded-xl border border-white/10">
                <span className="text-white font-medium">{t('Efek Suara (Web Audio Synthesizer)', 'Sound Effects (Web Audio)')}</span>
                <button
                  onClick={() => {
                    const next = !settingsState.soundEnabled;
                    setSettingsState({ ...settingsState, soundEnabled: next });
                    engineRef.current?.updateSettings({ soundEnabled: next });
                  }}
                  className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer ${
                    settingsState.soundEnabled ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {settingsState.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  <span>{settingsState.soundEnabled ? t('Aktif', 'On') : t('Mati', 'Muted')}</span>
                </button>
              </div>
              <div className="flex items-center justify-between bg-[#090d16] p-3 rounded-xl border border-white/10">
                <span className="text-white font-medium">{t('Tampilan Layar Penuh', 'Fullscreen Mode')}</span>
                <button
                  onClick={() => {
                    void handleToggleFullscreen();
                  }}
                  className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer ${
                    isFullscreen ? 'bg-sky-500 text-slate-950' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
                  }`}
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  <span>{isFullscreen ? t('Keluar', 'Exit') : t('Aktifkan', 'Enable')}</span>
                </button>
              </div>

              <div className="bg-[#090d16] p-3 rounded-xl border border-white/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-white font-medium flex items-center gap-1.5">
                      <Car className="w-4 h-4 text-sky-400" />
                      <span>{t('Volume Suara Kendaraan', 'Vehicle Engine Volume')}</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {t(
                        'Atur atau senyapkan suara mesin saat mengemudi',
                        'Lower or mute engine sound while driving'
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      const currentVol = settingsState.vehicleVolume ?? 0.5;
                      const nextVol = currentVol > 0.01 ? 0 : 0.5;
                      setSettingsState({ ...settingsState, vehicleVolume: nextVol });
                      engineRef.current?.updateSettings({ vehicleVolume: nextVol });
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 cursor-pointer ${
                      (settingsState.vehicleVolume ?? 0.5) <= 0.01
                        ? 'bg-slate-700 text-slate-300'
                        : 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                    }`}
                  >
                    {(settingsState.vehicleVolume ?? 0.5) <= 0.01
                      ? t('Senyap', 'Muted')
                      : `${Math.round((settingsState.vehicleVolume ?? 0.5) * 100)}%`}
                  </button>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  disabled={!settingsState.soundEnabled}
                  value={Math.round((settingsState.vehicleVolume ?? 0.5) * 100)}
                  onChange={(e) => {
                    const vol = Number(e.target.value) / 100;
                    setSettingsState({ ...settingsState, vehicleVolume: vol });
                    engineRef.current?.updateSettings({ vehicleVolume: vol });
                  }}
                  className="w-full accent-sky-400 cursor-pointer disabled:opacity-40"
                />
              </div>

              <div className="bg-[#090d16] p-3 rounded-xl border border-white/10 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-white font-medium">{t('Resolusi & Kualitas Grafis', 'Graphics Quality & Resolution')}</div>
                  <div className="flex items-center gap-1 shrink-0">
                    {(['low', 'medium', 'high'] as const).map((q) => (
                      <button
                        key={q}
                        onClick={() => {
                          setSettingsState({ ...settingsState, graphicsQuality: q });
                          engineRef.current?.updateSettings({ graphicsQuality: q });
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          settingsState.graphicsQuality === q
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {q === 'low'
                          ? t('Rendah', 'Low')
                          : q === 'medium'
                            ? t('Sedang', 'Medium')
                            : t('Tinggi', 'High')}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="text-[11px] text-slate-400 leading-snug">
                  {settingsState.graphicsQuality === 'low'
                    ? t(
                        'Rendah: Daun pohon simpel, gelombang air ringan, bayangan & partikel dikurangi agar lancar di semua perangkat.',
                        'Low: Simple tree canopies, minimal water waves, shadows & particles reduced for maximum smoothness.'
                      )
                    : settingsState.graphicsQuality === 'medium'
                      ? t(
                          'Sedang: Pohon berdaun bulat dengan tepi luar rinci, struktur gelombang air sedang, bayangan & detail seimbang.',
                          'Medium: Rounded tree canopies with detailed outer leaf edges, fuller water waves & balanced shadows.'
                        )
                      : t(
                          'Tinggi: Daun pohon & kelapa full rinci berlapis, riak gelombang air kecil-kecil detail, jarak pandang & bayangan maksimal.',
                          'High: Full multi-layer detailed foliage & palm fronds, intricate fine water ripples, max view distance & sharp shadows.'
                        )}
                </div>
              </div>

              <div className="bg-[#090d16] p-3 rounded-xl border border-white/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-white font-medium">
                      {t('Populasi NPC, Hewan & Lalu Lintas', 'NPC, Wildlife & Traffic Population')}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {t(
                        'Atur persentase NPC, kendaraan lalu lintas, burung & hewan aktif di chunk sekitar Anda.',
                        'Adjust the percentage of active NPCs, traffic vehicles, birds & wildlife inside nearby chunks.'
                      )}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 shrink-0">
                    {settingsState.populationDensity ?? 60}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={settingsState.populationDensity ?? 60}
                  onChange={(e) => {
                    const pop = Number(e.target.value);
                    setSettingsState({ ...settingsState, populationDensity: pop });
                    engineRef.current?.updateSettings({ populationDensity: pop });
                  }}
                  className="w-full accent-emerald-400 cursor-pointer"
                />
                <div className="flex items-center justify-between gap-1.5 pt-0.5">
                  {[0, 25, 50, 75, 100].map((pct) => (
                    <button
                      key={pct}
                      onClick={() => {
                        setSettingsState({ ...settingsState, populationDensity: pct });
                        engineRef.current?.updateSettings({ populationDensity: pct });
                      }}
                      className={`flex-1 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        (settingsState.populationDensity ?? 60) === pct
                          ? 'bg-emerald-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {pct === 0 ? t('0% (Kosong)', '0% (Off)') : `${pct}%`}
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
                    <span>{t('Hapus & Reset Progres Permainan', 'Erase & Reset Game Progress')}</span>
                  </button>
                ) : (
                  <div className="bg-red-950/50 border border-red-500/40 p-3 rounded-xl space-y-2">
                    <p className="text-red-200">{t('Yakin ingin menghapus semua uang, ikan, dan misi?', 'Are you sure you want to delete all money, fish, and quests?')}</p>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          engineRef.current?.resetAllProgress();
                          setSettingsState(loadGameData().settings);
                          setConfirmReset(false);
                        }}
                        className="flex-1 py-1.5 rounded-lg bg-red-500 text-white font-bold"
                      >
                        {t('Ya, Hapus Data', 'Yes, Reset')}
                      </button>
                      <button
                        onClick={() => setConfirmReset(false)}
                        className="flex-1 py-1.5 rounded-lg bg-slate-800 text-slate-300"
                      >
                        {t('Batal', 'Cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Onboarding Tutorial Card (Shown for New Players Only) */}
      {hud && hud.started && !hud.paused && !hud.tutorialCompleted && hud.activeModal === 'none' && (
        <Suspense fallback={null}>
          <OnboardingTutorialCard
            steps={hud.tutorialSteps}
            isEn={isEn}
            onGoToTunnel={() => engineRef.current?.navigateToDarkValleyTunnel()}
            onSkip={() => engineRef.current?.skipOrFinishTutorial()}
          />
        </Suspense>
      )}

      {/* Personal City Builder HUD Drawer (Owner Only, Saved Encrypted With Balance) */}
      {hud &&
        hud.started &&
        !hud.paused &&
        hud.activeModal === 'none' &&
        hud.worldMode === 'personal_city' &&
        hud.activePersonalCity && (
          <Suspense fallback={null}>
            <PersonalCityBuilderDrawer
              city={hud.activePersonalCity}
              objects={hud.personalCityObjects}
              money={hud.money}
              vaultProtected={hud.vaultProtected}
              isOwner={
                !authUser
                  ? hud.activePersonalCity.cityId === 'city_local_preview'
                  : hud.activePersonalCity.ownerId === authUser.uid
              }
              isEn={isEn}
              selectedLotId={hud.selectedPersonalCityLotId}
              onSelectLot={(lotId) => engineRef.current?.selectPersonalCityBlock(lotId)}
              onSelectNearestLot={() => engineRef.current?.selectNearestFreePersonalLot() ?? null}
              onBuilderOpenChange={(open) => engineRef.current?.setPersonalCityBuilderOpen(open)}
              onPlace={(kind) => engineRef.current?.placePersonalCityObject(kind) ?? Promise.resolve(false)}
              onUpgrade={(objectId) =>
                engineRef.current?.upgradePersonalCityObject(objectId) ?? Promise.resolve(false)
              }
              onDelete={(objectId) =>
                engineRef.current?.deletePersonalCityObject(objectId) ?? Promise.resolve(false)
              }
              onCollectRent={() => engineRef.current?.collectPersonalCityRent() ?? Promise.resolve(false)}
            />
          </Suspense>
        )}

      {/* Incoming Courier / Home Service Job Offer Notification */}
      {hud &&
        hud.started &&
        !hud.paused &&
        hud.activeModal === 'none' &&
        hud.pendingJobOffer && (
          <Suspense fallback={null}>
            <IncomingJobOfferBanner
              offer={hud.pendingJobOffer}
              onAccept={() => engineRef.current?.acceptPendingJobOffer()}
              onAcceptAndGuide={() => {
                const offer = hud.pendingJobOffer;
                engineRef.current?.acceptPendingJobOffer();
                if (offer) {
                  const isService = offer.jobKind === 'clean_house' || offer.jobKind === 'repair_house';
                  const pos = isService || !offer.pickedUp ? offer.pickupPos : offer.dropoffPos;
                  const label = isService || !offer.pickedUp ? offer.pickupLabel : offer.dropoffLabel;
                  handleStartNavigation({
                    id: `job_active:${offer.id}`,
                    name: label,
                    subtitle: offer.title,
                    x: pos.x,
                    z: pos.z,
                    color: '#10b981',
                  });
                }
              }}
              onNext={() => engineRef.current?.declineOrNextJobOffer(false)}
              onDismiss={() => engineRef.current?.declineOrNextJobOffer(true)}
            />
          </Suspense>
        )}

      {/* Active Home Cleaning / Repair Work Progress Bar */}
      {hud && hud.started && !hud.paused && hud.activeServiceTask && (
        <Suspense fallback={null}>
          <ServiceTaskOverlay task={hud.activeServiceTask} />
        </Suspense>
      )}

      {/* Modal: Tasks, Courier Jobs, Home Services, Timed Missions & Stamina Bonuses */}
      {hud && hud.activeModal === 'jobs' && (
        <Suspense fallback={null}>
          <JobsAndQuestsModal
            hud={hud}
            activeNavTargetId={activeNavTarget?.id ?? null}
            onClose={() => engineRef.current?.toggleModal('none')}
            onStartNavigation={(target) => handleStartNavigation(target)}
            onStopNavigation={handleStopNavigation}
            onToggleCourier={() => engineRef.current?.toggleCourierJob()}
            onToggleService={() => engineRef.current?.toggleServiceJob()}
            onToggleMissions={() => engineRef.current?.toggleMissions()}
            onRequestJob={(cat, scope) => engineRef.current?.requestJobOffer(cat, scope)}
            onCancelActiveJob={() => engineRef.current?.cancelActiveJob()}
            onStartRushMission={(scope) => engineRef.current?.startRandomRushMission(scope)}
            onRestartTimedMission={(id) => engineRef.current?.restartTimedMission(id)}
            onClaimStaminaBonus={() => engineRef.current?.claimStarterStaminaBonus()}
            onUseEnergyPack={(kind) => engineRef.current?.useEnergyPack(kind)}
            onBuyBoostPack={(id) => engineRef.current?.buyRetailItem('souvenir_snack', id)}
          />
        </Suspense>
      )}

      {/* Modal: Buyable Residential Houses & Multi-Floor Apartments + Varied Rent */}
      {hud && hud.activeModal === 'properties' && (
        <Suspense fallback={null}>
          <PropertyPortfolioModal
            hud={hud}
            onClose={() => engineRef.current?.toggleModal('none')}
            onBuyProperty={(kind) => engineRef.current?.buyProperty(kind)}
            onCollectRent={() => engineRef.current?.collectPropertyRent()}
          />
        </Suspense>
      )}

      {/* Dark Valley Tunnel Destination Selector Modal */}
      {hud && hud.activeModal === 'tunnel_portal' && (
        <Suspense fallback={null}>
          <TunnelPortalModal
            hud={hud}
            authUser={authUser}
            ownCity={ownCity}
            otherCities={otherCities}
            onlineOwnerIds={new Set(onlinePlayers.map((p) => p.uid))}
            activeVisitRequest={activeVisitRequest}
            visitBusy={visitBusy}
            loading={portalLoading}
            isEn={isEn}
            onRefresh={() => void refreshPortalDestinations()}
            onEnterCity={(city) => {
              void enterCityAndLoadObjects(city);
            }}
            onRequestVisit={(city) => {
              void handleRequestVisit(city);
            }}
            onCancelVisitRequest={(reqId) => {
              void handleCancelVisitRequest(reqId);
            }}
            onClearVisitRequest={() => setActiveVisitRequest(null)}
            onReturnAdventure={() => {
              engineRef.current?.returnToAdventureCity();
              if (authUser) {
                const snap = engineRef.current?.getLocalPresenceSnapshot();
                if (snap) void multiplayerManager.publishPresence(authUser, snap, { force: true });
              }
            }}
            onBackOut={() => engineRef.current?.backOutFromTunnel()}
            onSignIn={() => void handleGoogleSignIn()}
          />
        </Suspense>
      )}

      {/* Player Profile, Bank & Personal City Access Settings Modal */}
      {hud && hud.activeModal === 'profile' && (
        <Suspense fallback={null}>
          <ProfileBankModal
            hud={hud}
            authUser={authUser}
            ownCity={ownCity}
            cloudSyncStatus={cloudSyncStatus}
            isEn={isEn}
            onClose={() => engineRef.current?.toggleModal('none')}
            onSignIn={() => void handleGoogleSignIn()}
            onSignOut={() => void handleSignOut()}
            onSyncNow={() => void handleManualCloudSync()}
            onDeposit={(amt) => {
              engineRef.current?.depositToBank(amt);
            }}
            onWithdraw={(amt) => {
              engineRef.current?.withdrawFromBank(amt);
            }}
            onSaveCitySettings={handleSaveCitySettings}
            onGoToTunnel={() => engineRef.current?.navigateToDarkValleyTunnel()}
            onApplyCharacterTemplate={(cfg) => {
              engineRef.current?.loadCharacterConfiguration(cfg);
              engineRef.current?.toggleModal('none');
            }}
            onOpenCharacterStudio={() => engineRef.current?.toggleModal('character')}
          />
        </Suspense>
      )}

      {/* Initial Auth Checking Splash */}
      {hud && !authReady && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090d16]/75 p-4">
          <div className="px-5 py-3 rounded-2xl bg-[#0f172a] border border-cyan-400/30 text-sm font-semibold text-slate-200 shadow-2xl">
            {t('Menyiapkan Kota & Akun...', 'Loading City & Account...')}
          </div>
        </div>
      )}

      {/* Guest 1-House-Block Boundary Login Prompt Modal */}
      {hud && authReady && hud.loginPromptOpen && !authUser && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#090d16]/80 p-4">
          <div className="max-w-md w-full bg-[#0f172a] border border-cyan-400/35 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center mx-auto">
              <LogIn className="w-6 h-6 text-cyan-300" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg md:text-xl font-bold font-display text-white">
                {t('Login untuk Melanjutkan Penjelajahan', 'Sign In to Keep Exploring')}
              </h2>
              <p className="text-xs md:text-sm text-slate-300 leading-relaxed">
                {t(
                  'Kamu sudah bergerak sejauh radius 1 blok rumah dari titik awal. Masuk dengan Google untuk menjelajahi seluruh kota dan menyimpan posisi terakhirmu secara otomatis.',
                  'You moved 1 house block from your starting spot. Sign in with Google to explore the whole city and save your position automatically.'
                )}
              </p>
            </div>
            {authError && <div className="text-xs text-rose-400 font-medium">{authError}</div>}
            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleGoogleSignIn()}
                className="w-full py-3 px-4 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:opacity-50 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>
                  {authBusy
                    ? t('Menghubungkan...', 'Signing in...')
                    : t('Masuk dengan Google', 'Sign In with Google')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.dismissGuestLoginPrompt()}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-amber-300" />
                <span>{t('Kembali ke Area Awal', 'Return Inside Starting Block')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Start Screen / Login & Pause Overlay */}
      {hud && authReady && (!hud.started || hud.paused) && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090d16]/80 p-4 overflow-y-auto">
          <div className="max-w-lg w-full bg-[#0f172a] border border-white/15 rounded-2xl p-6 md:p-7 text-center space-y-4 shadow-2xl my-auto">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold tracking-widest text-amber-400 text-left">
                OPEN WORLD CITY LIFE & PERSONAL CITY BUILDING
              </p>
              <div className="inline-flex items-center gap-1 bg-[#090d16] p-1 rounded-lg border border-white/10 text-[11px] shrink-0">
                <Globe className="w-3.5 h-3.5 text-cyan-400 ml-1" />
                <button
                  onClick={() => handleLanguageChange('id')}
                  className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                    language === 'id' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  ID
                </button>
                <button
                  onClick={() => handleLanguageChange('en')}
                  className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                    language === 'en' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  EN
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <h1 className="text-2xl md:text-3xl font-bold font-display text-white">
                Mini Life City: Adventure City
              </h1>
              <p className="text-xs md:text-sm text-slate-300 leading-relaxed">
                {t(
                  'Jelajahi Adventure City, bekerja & kumpulkan uang, lalu masuk ke Terowongan Lembah Gelap menuju Kota Pribadi kamu dan kunjungi kota pemain lain secara online!',
                  'Explore Adventure City, work & earn money, then drive through the Dark Valley Tunnel to your Personal City Valley and visit other players online!'
                )}
              </p>
            </div>

            {/* Online Account & Cloud Persistence Card */}
            <div className="bg-[#090d16] border border-cyan-400/25 rounded-xl p-3.5 text-left space-y-2.5">
              {authUser ? (
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-emerald-300">
                      {isReturningPlayer
                        ? t('Selamat datang kembali! Progres & lokasi terakhir dimuat.', 'Welcome back! Progress & last location restored.')
                        : t('Akun Cloud Aktif · Siap Memulai!', 'Cloud Account Connected · Ready to Play!')}
                    </div>
                    <div className="text-xs text-white font-semibold truncate mt-0.5">
                      {currentOverheadUsername} · Lv.{hud.level} · {hud.money}$T (+{hud.bankBalance}$T Bank)
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    {cloudSyncStatus}
                  </span>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="text-xs text-slate-300">
                    <div className="font-bold text-cyan-300">
                      {t('Login Akun Online (Firebase)', 'Online Account Login (Firebase)')}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {t(
                        'Simpan uang, kendaraan, progres & akses Kota Pribadi lintas sesi.',
                        'Save cash, vehicles, progress & Personal City access across sessions.'
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!authReady || authBusy}
                    onClick={() => void handleGoogleSignIn()}
                    className="shrink-0 px-3.5 py-2 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:opacity-50 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>
                      {authBusy
                        ? t('Menghubungkan...', 'Signing in...')
                        : t('Masuk dengan Google', 'Sign In with Google')}
                    </span>
                  </button>
                </div>
              )}
              {authError && <div className="text-[11px] text-rose-400">{authError}</div>}
            </div>

            <div className="grid grid-cols-3 gap-2 text-left bg-[#090d16] p-3 rounded-xl border border-white/10 text-xs">
              <div>
                <div className="font-bold text-amber-400">{t('Adventure City', 'Adventure City')}</div>
                <div className="text-slate-400 mt-0.5">{t('Kota utama lengkap dengan toko, kerja & transportasi', 'Main city with shops, jobs & transit')}</div>
              </div>
              <div>
                <div className="font-bold text-cyan-400">{t('Terowongan Gelap', 'Dark Tunnel')}</div>
                <div className="text-slate-400 mt-0.5">{t('Portal ke Lembah Kota Pribadi & kota pemain lain', 'Portal to Personal City & other players')}</div>
              </div>
              <div>
                <div className="font-bold text-emerald-400">{t('Cloud Save', 'Cloud Save')}</div>
                <div className="text-slate-400 mt-0.5">{t('Saldo, bank, level & posisi aman tersimpan', 'Cash, bank, level & safe location saved')}</div>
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
                <span>{t('Mode Kurir', 'Courier Mode')}</span>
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
                <span>{t('Mode Misi', 'Quest Mode')}</span>
                <span>{hud.missionsActive ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <button
                onClick={() => engineRef.current?.startGame()}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold font-display text-sm md:text-base transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Gamepad2 className="w-5 h-5" />
                <span>
                  {hud.started
                    ? t('LANJUTKAN BERMAIN', 'RESUME ADVENTURE')
                    : isReturningPlayer
                    ? t('LANJUTKAN DI ADVENTURE CITY', 'CONTINUE IN ADVENTURE CITY')
                    : t('MASUK ADVENTURE CITY', 'ENTER ADVENTURE CITY')}
                </span>
              </button>
              <button
                onClick={() => {
                  engineRef.current?.startGame();
                  engineRef.current?.toggleModal('character');
                }}
                className="w-full sm:w-auto px-4 py-3 rounded-xl bg-pink-500/20 border border-pink-400/50 hover:bg-pink-500/30 text-pink-200 font-semibold text-xs md:text-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <User className="w-4 h-4" />
                <span>{t('Karakter', 'Customize')}</span>
              </button>
              <button
                onClick={() => engineRef.current?.toggleModal('controls')}
                className="w-full sm:w-auto px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs md:text-sm transition-colors cursor-pointer"
              >
                {t('Kontrol', 'Controls')}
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
          <h2 className="text-2xl font-bold font-display text-white">{t('Tidur Nyenyak...', 'Sleeping Soundly...')}</h2>
          <p className="text-xs md:text-sm text-slate-300 max-w-xs">
            {t(
              'Mempercepat waktu malam hingga matahari terbit pagi hari (06:30).',
              'Fast-forwarding through the night until sunrise (06:30).'
            )}
          </p>
        </div>
      )}
    </div>
  );
}

