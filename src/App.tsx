import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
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
  EyeOff,
  Bus,
  MapPin,
  Navigation,
  CloudRain,
  Snowflake,
  Globe,
  Menu,
  Search,
  LogIn,
  Landmark,
  Home,
  Rocket,
  Shield,
  Clock,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { GameEngine } from './game/GameEngine';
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
import {
  IncomingJobOfferBanner,
  JobsAndQuestsModal,
  PropertyPortfolioModal,
  ServiceTaskOverlay,
} from './components/JobsAndPropertyModals';
import {
  MultiplayerOverlay,
  VisitNotificationBanner,
} from './components/MultiplayerOverlay';
import { authManager } from './systems/AuthManager';
import { playerManager } from './systems/PlayerManager';
import { cityPortalManager, createOfflineDemoCity } from './systems/CityPortalManager';
import { multiplayerManager } from './systems/MultiplayerManager';
import { soundSystem } from './game/SoundSystem';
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
  const [settingsState, setSettingsState] = useState(() => loadGameData().settings);
  const [selectedBusDestId, setSelectedBusDestId] = useState<string>(CORE_BUS_DESTINATIONS[0].id);
  const [mapSearchQuery, setMapSearchQuery] = useState('');
  const [mapFocusPlace, setMapFocusPlace] = useState<{
    id: string;
    name: string;
    subtitle: string;
    x: number;
    z: number;
    color: string;
  } | null>(null);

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
      engine.setCloudSaveCallback(null);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Subscribe to Firebase Auth & hydrate Cloud Profile + Personal City
  useEffect(() => {
    let cancelled = false;
    let lastHydratedUid: string | null = null;
    const unsub = authManager.subscribe(async (snap) => {
      if (cancelled) return;
      const user = snap.user;
      setAuthUser(user);
      setAuthReady(snap.ready);
      setAuthBusy(snap.signingIn);
      setAuthError(snap.error);

      if (!snap.ready) return;

      engineRef.current?.setAuthState(Boolean(user), user?.uid || '');

      if (!user) {
        lastHydratedUid = null;
        setIsReturningPlayer(false);
        setCloudSyncStatus(isEn ? 'Local Only' : 'Lokal');
        setOwnCity(createOfflineDemoCity());
        setOtherCities([]);
        engineRef.current?.setVaultProtected(false);
        engineRef.current?.setVaultCityMetaCallback(null);
        engineRef.current?.setCloudSaveCallback(null);
        if (!hasAutoStartedRef.current) {
          hasAutoStartedRef.current = true;
          engineRef.current?.startGame();
        }
        return;
      }

      if (lastHydratedUid === user.uid) return;
      lastHydratedUid = user.uid;

      setCloudSyncStatus(isEn ? 'Syncing...' : 'Menyinkronkan...');
      try {
        const localSeed = engineRef.current?.getCloudSaveSnapshot() ?? loadGameData();
        const result = await playerManager.loadOrCreateCloudProfile(user, localSeed);
        if (cancelled) return;
        setIsReturningPlayer(result.isReturningPlayer);
        engineRef.current?.setVaultProtected(result.vaultProtected);
        engineRef.current?.applyCloudProfile(result.saveData, result.isReturningPlayer);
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
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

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

  // Subscribe to Real-Time Online Players & Incoming City Visit Notifications
  useEffect(() => {
    if (!authUser || !authUser.emailVerified) {
      setOnlinePlayers([]);
      setIncomingVisitRequests([]);
      engineRef.current?.setLocalPlayerUid('');
      engineRef.current?.setRemotePlayers([]);
      engineRef.current?.setPresenceTickCallback(null);
      return;
    }

    engineRef.current?.setLocalPlayerUid(authUser.uid);

    const unsubOnline = multiplayerManager.subscribeOnlinePlayers(authUser.uid, (players) => {
      setOnlinePlayers(players);
      engineRef.current?.setRemotePlayers(players);
    });

    const unsubVisits = multiplayerManager.subscribeIncomingVisitRequests(authUser.uid, (reqs) => {
      const hasNew = reqs.some((r) => !prevIncomingReqIdsRef.current.has(r.requestId));
      prevIncomingReqIdsRef.current = new Set(reqs.map((r) => r.requestId));
      if (hasNew) {
        soundSystem.playBikeBell();
      }
      setIncomingVisitRequests(reqs);
    });

    engineRef.current?.setPresenceTickCallback((snap) => {
      void multiplayerManager.publishPresence(authUser, snap);
    });

    const initSnap = engineRef.current?.getLocalPresenceSnapshot();
    if (initSnap) {
      void multiplayerManager.publishPresence(authUser, initSnap, { force: true });
    }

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

    const handleUnload = () => {
      void multiplayerManager.markOffline(authUser);
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      window.clearInterval(staleTimer);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      unsubOnline();
      unsubVisits();
      engineRef.current?.setLocalPlayerUid('');
      engineRef.current?.setPresenceTickCallback(null);
    };
  }, [authUser?.uid, authUser?.emailVerified]);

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
    const snap = engineRef.current.getLocalPresenceSnapshot();
    void multiplayerManager.publishPresence(authUser, snap, { chatText: text, force: true });
    engineRef.current.showNotification(`💬 ${text}`);
  };

  // Camera look drag handlers on the 3D viewport (disabled in Character Studio so OrbitControls owns input)
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (topMenuOpen) setTopMenuOpen(false);
    if (hud?.interactionMenuOpen) engineRef.current?.closeInteractionMenu();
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
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="relative w-full h-full overflow-hidden bg-[#090d16] select-none"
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

      {/* Compact Top-Left Corner Dropdown Menu + Clock + Location Badge */}
      {hud && hud.activeModal !== 'character' && (
        <div className="fixed top-3 left-3 z-30 flex flex-col items-start gap-1.5 max-w-[calc(100vw-160px)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setTopMenuOpen((prev) => !prev)}
              className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#090d16]/90 hover:bg-[#111827] border border-white/15 text-xs text-slate-200 shadow-lg transition-colors cursor-pointer"
            >
              <Menu className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="font-semibold text-white">{t('Menu', 'Menu')}</span>
              <span className="text-slate-600">·</span>
              <span className="font-mono-num text-amber-300 font-bold">Lv.{hud.level}</span>
              <span className="text-slate-600">·</span>
              <span className="font-mono-num text-emerald-400 font-bold">${hud.money}</span>
              <span className="text-slate-600">·</span>
              <span className="font-mono-num text-slate-200">{formatClock(hud.timeOfDay)}</span>
              {(hud.weather !== 'clear' || hud.inSnowRegion) && (
                hud.weather === 'rain' ? (
                  <CloudRain className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                ) : (
                  <Snowflake className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                )
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${topMenuOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {/* Location Info Badge Positioned Right Next to the Clock */}
            <button
              onClick={() => {
                setTopMenuOpen(false);
                engineRef.current?.toggleModal('map');
              }}
              title={t('Buka Peta & Cari Lokasi', 'Open Map & Search Places')}
              className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#090d16]/90 hover:bg-[#111827] border border-cyan-400/30 text-xs text-slate-200 shadow-lg transition-colors cursor-pointer max-w-[215px]"
            >
              <MapPin className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="font-mono-num font-bold text-cyan-300 shrink-0">[{hud.currentCityCode}]</span>
              <span className="text-slate-100 font-medium truncate">{hud.currentCityName}</span>
            </button>

            {/* Quick 1-Tap Hide Character / Direct First-Person POV Toggle */}
            <button
              onClick={() => engineRef.current?.toggleHideCharacter()}
              title={t(
                'Sembunyikan Karakter / Kamera POV Langsung (V) — Tampilkan stang sepeda/motor atau stir & dashboard mobil',
                'Hide Character / Direct First-Person POV (V) — Show handlebars or car steering & dashboard'
              )}
              className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold shadow-lg transition-colors cursor-pointer shrink-0 ${
                hud.hideCharacter
                  ? 'bg-emerald-600/90 hover:bg-emerald-500 border-emerald-300/60 text-white'
                  : 'bg-[#090d16]/90 hover:bg-[#111827] border-white/15 text-slate-200'
              }`}
            >
              {hud.hideCharacter ? (
                <EyeOff className="w-3.5 h-3.5 text-white shrink-0" />
              ) : (
                <Eye className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {hud.hideCharacter ? t('POV Aktif', 'POV On') : t('Hide Karakter', 'Hide Char')}
              </span>
              <span className="sm:hidden">{hud.hideCharacter ? 'POV' : 'Hide'}</span>
            </button>

            {hud.started && !hud.paused && (
              <>
                <button
                  onClick={() => engineRef.current?.toggleModal('jobs')}
                  title={t('Tugas, Kurir, Jasa, Misi & Bonus Stamina', 'Tasks, Courier, Home Service, Quests & Stamina Bonuses')}
                  className={`relative flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold shadow-lg transition-colors cursor-pointer shrink-0 ${
                    hud.activeModal === 'jobs'
                      ? 'bg-emerald-500 border-emerald-300 text-slate-950'
                      : 'bg-[#090d16]/90 hover:bg-[#111827] border-emerald-400/35 text-emerald-200'
                  }`}
                >
                  <Briefcase className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">{t('Tugas & Job', 'Jobs & Quests')}</span>
                  <span className="sm:hidden">{t('Job', 'Jobs')}</span>
                  {(hud.pendingJobOffer || hud.activeCourierJob || !hud.staminaBonusClaimed) && (
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                  )}
                </button>

                <button
                  onClick={() => engineRef.current?.toggleModal('properties')}
                  title={t('Beli Rumah & Apartemen Sewaan (Pendapatan Variatif)', 'Buy Houses & Apartments for Varied Rental Income')}
                  className={`relative flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold shadow-lg transition-colors cursor-pointer shrink-0 ${
                    hud.activeModal === 'properties'
                      ? 'bg-cyan-400 border-cyan-200 text-slate-950'
                      : 'bg-[#090d16]/90 hover:bg-[#111827] border-cyan-400/35 text-cyan-200'
                  }`}
                >
                  <Home className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">{t('Properti', 'Property')}</span>
                  {hud.ownedProperties.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded bg-cyan-500/25 text-cyan-200 font-mono-num text-[10px]">
                      {hud.ownedProperties.length}
                    </span>
                  )}
                  {hud.ownedProperties.length > 0 && hud.propertyRentCooldownSec === 0 && (
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  )}
                </button>

                <MultiplayerOverlay
                  hud={hud}
                  isSignedIn={Boolean(authUser)}
                  isVerified={Boolean(authUser?.emailVerified)}
                  onlinePlayers={onlinePlayers}
                  isEn={isEn}
                  onSignIn={() => void handleGoogleSignIn()}
                  onTeleportToPlayer={(p) => engineRef.current?.teleportNearPlayer(p.x, p.z, p.displayName)}
                  onSendChat={handleSendMultiplayerChat}
                />
              </>
            )}
          </div>

          {/* Player Stamina Bar + Quick Stamina Packs & Boosters */}
          {hud.started && (
            <div className="flex flex-wrap items-center gap-1.5">
              <div
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#090d16]/90 border shadow-lg text-[11px] ${
                  hud.stamina < 25
                    ? 'border-rose-500/60'
                    : hud.stamina < 35
                    ? 'border-amber-400/50'
                    : hud.stamina >= 80
                    ? 'border-emerald-400/40'
                    : 'border-white/15'
                }`}
                title={t('Stamina Pemain · Jaga >= 80% agar gerak lebih cepat!', 'Player Stamina · Keep >= 80% for faster speed!')}
              >
                <Zap
                  className={`w-3.5 h-3.5 shrink-0 ${
                    hud.stamina < 25
                      ? 'text-rose-400 animate-pulse'
                      : hud.stamina < 35
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                />
                <span className="text-slate-300 font-semibold shrink-0">{t('Stamina', 'Stamina')}</span>
                <div className="w-20 sm:w-28 h-2 rounded-full bg-slate-800 overflow-hidden border border-white/10">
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
                  <span className="text-[10px] font-semibold text-amber-300 shrink-0">
                    · {t('Lelah', 'Tired')}
                  </span>
                )}
                {hud.stamina >= 80 && (
                  <span className="hidden sm:inline text-[10px] font-semibold text-emerald-300 shrink-0">
                    · {t('Prima', 'Prime')}
                  </span>
                )}
              </div>

              {!hud.staminaBonusClaimed && (
                <button
                  onClick={() => engineRef.current?.claimStarterStaminaBonus()}
                  className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[11px] shadow-lg transition-colors cursor-pointer"
                >
                  {t('Klaim Bonus Stamina', 'Claim Stamina Bonus')}
                </button>
              )}

              {hud.energyPacks.mealCount > 0 && hud.stamina < 85 && (
                <button
                  onClick={() => engineRef.current?.useEnergyPack('meal')}
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-[11px] shadow-lg transition-colors cursor-pointer"
                >
                  {t(`Isi Stamina (x${hud.energyPacks.mealCount})`, `Refill Stamina (x${hud.energyPacks.mealCount})`)}
                </button>
              )}

              {hud.energyPacks.turboCount > 0 && hud.turboBoostTimer <= 0 && (
                <button
                  onClick={() => engineRef.current?.useEnergyPack('turbo')}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-amber-400/50 text-amber-300 font-bold text-[11px] shadow-lg flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Rocket className="w-3 h-3" />
                  <span>{t(`Turbo (x${hud.energyPacks.turboCount})`, `Turbo (x${hud.energyPacks.turboCount})`)}</span>
                </button>
              )}
            </div>
          )}

          {topMenuOpen && (
            <div className="w-60 bg-[#090d16]/95 border border-white/15 rounded-xl p-1.5 shadow-2xl text-xs space-y-0.5">
              <div className="px-2.5 py-1.5 border-b border-white/10 mb-1 flex items-center justify-between">
                <span className="font-bold font-display text-white tracking-wide text-[11px]">MINI LIFE CITY</span>
                <span className="text-[10px] text-cyan-300 font-mono-num">[{hud.currentCityCode}]</span>
              </div>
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
                {(hud.courierJobActive || hud.serviceJobActive) && (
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
                <span className="text-[10px] font-mono text-emerald-300">${hud.bankBalance}</span>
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

              {hud.started && (
                <div className="pt-1 mt-1 border-t border-white/10">
                  <button
                    onClick={() => {
                      setTopMenuOpen(false);
                      engineRef.current?.togglePause();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {hud.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    <span>{hud.paused ? t('Lanjutkan Game', 'Resume Game') : t('Jeda Permainan', 'Pause Game')}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Compact Top-Left Active Vehicle / Ride / Delivery / Courier / Service / Boost / Timed Mission Chips */}
      {hud &&
        hud.started &&
        !hud.paused &&
        hud.activeModal !== 'character' &&
        (hud.inVehicle ||
          hud.inTrain ||
          hud.inCableCar ||
          hud.inFerrisWheel ||
          Boolean(hud.activeParkRide) ||
          hud.hasDeliveryPackage ||
          Boolean(hud.activeCourierJob) ||
          hud.timedRushMission?.status === 'active' ||
          (hud.missionsActive && hud.activeMissionTimeLeft !== null) ||
          hud.turboBoostTimer > 0 ||
          hud.staminaShieldTimer > 0 ||
          hud.speedBoostTimer > 0) && (
          <div className="fixed top-[5.25rem] left-3 z-10 pointer-events-none flex flex-col items-start gap-1.5">
            {hud.inTrain && (
              <div className="bg-[#090d16]/90 border border-amber-400/40 text-xs px-3 py-1.5 rounded-lg flex items-center gap-2.5 shadow-lg">
                <Train className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="text-amber-300 font-semibold">
                  {t('Kereta', 'Train')} · {hud.trainStationName || t('Rute Kota', 'City Route')}
                </span>
                <span className="font-mono-num font-bold text-white">{hud.speedKmh} KM/H</span>
              </div>
            )}
            {hud.inCableCar && (
              <div className="bg-[#090d16]/90 border border-cyan-400/40 text-xs px-3 py-1.5 rounded-lg flex items-center gap-2.5 shadow-lg">
                <Train className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="text-cyan-300 font-semibold">
                  {t('KRL Gantung', 'Sky Monorail')} · {hud.cableCarStationName || t('Antar-Kota', 'Inter-City')}
                </span>
                <span className="font-mono-num font-bold text-white">{hud.speedKmh} KM/H</span>
              </div>
            )}
            {(hud.inFerrisWheel || hud.activeParkRide) && (
              <div className="bg-[#090d16]/90 border border-purple-400/40 text-xs px-3 py-1.5 rounded-lg flex items-center gap-2 shadow-lg">
                <Sparkles className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                <span className="text-purple-200 font-semibold">
                  {t('Naik', 'Riding')}{' '}
                  {hud.activeParkRide === 'carousel'
                    ? t('Komidi Putar', 'Carousel')
                    : hud.activeParkRide === 'swing'
                    ? t('Ayunan Taman', 'Park Swing')
                    : hud.activeParkRide === 'pirate_ship'
                    ? t('Kapal Kora-Kora', 'Pirate Ship')
                    : t('Bianglala Raksasa', 'Giant Ferris Wheel')}
                </span>
              </div>
            )}
            {hud.inVehicle && !hud.inTrain && !hud.inCableCar && (
              <div className="bg-[#090d16]/90 border border-white/15 text-xs px-3 py-1.5 rounded-lg flex flex-wrap items-center gap-2.5 shadow-lg pointer-events-auto">
                <span className="text-slate-300 font-medium">{hud.activeVehicleName}</span>
                {hud.isPillion && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-bold text-[9px]">
                    {hud.ridingDriverName
                      ? t(`BONCENG · Supir: ${hud.ridingDriverName}`, `RIDING · Driver: ${hud.ridingDriverName}`)
                      : t('BONCENG', 'PILLION')}
                  </span>
                )}
                {(hud.maxPassengers ?? 0) > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 font-mono-num font-bold text-sky-200 text-[10px]">
                    👥 {(hud.passengerCount ?? 0) + 1}/{(hud.maxPassengers ?? 0) + 1}
                  </span>
                )}
                <span className="font-mono-num font-bold text-amber-400">{hud.speedKmh} KM/H</span>
                {hud.inHelicopter && (
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 font-mono-num font-bold text-sky-300 text-[11px]">
                    ALT {hud.altitude}m
                  </span>
                )}
                <span className="flex items-center gap-1 text-slate-300 font-mono-num">
                  <Fuel className="w-3 h-3 text-amber-400" />
                  {hud.fuel}%
                </span>
                <span className="flex items-center gap-1 text-slate-300 font-mono-num">
                  <Wrench className="w-3 h-3 text-sky-400" />
                  {hud.vehicleHealth}%
                </span>
                {hud.inHelicopter && (
                  <span className="text-[10px] text-slate-400 hidden sm:inline">
                    {t('Space/R Naik · Shift/Q Turun', 'Space/R Up · Shift/Q Down')}
                  </span>
                )}
                {hud.inBus && (
                  <button
                    onClick={() => engineRef.current?.openBusTransportModal()}
                    className="px-2 py-0.5 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Bus className="w-3 h-3" />
                    <span>{t('Tujuan Bus', 'Bus Routes')}</span>
                  </button>
                )}
              </div>
            )}
            {hud.turboBoostTimer > 0 && (
              <div className="bg-[#090d16]/90 border border-amber-400/50 text-amber-200 text-xs px-3 py-1.5 rounded-lg flex items-center gap-2 shadow-lg">
                <Rocket className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>
                  {t('Turbo Super', 'Super Turbo')} · <strong className="font-mono-num text-white">{hud.turboBoostTimer}s</strong>
                </span>
              </div>
            )}
            {hud.staminaShieldTimer > 0 && (
              <div className="bg-[#090d16]/90 border border-cyan-400/50 text-cyan-200 text-xs px-3 py-1.5 rounded-lg flex items-center gap-2 shadow-lg">
                <Shield className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>
                  {t('Perisai Stamina', 'Stamina Shield')} · <strong className="font-mono-num text-white">{hud.staminaShieldTimer}s</strong>
                </span>
              </div>
            )}
            {hud.speedBoostTimer > 0 && (
              <div className="bg-[#090d16]/90 border border-pink-400/50 text-pink-200 text-xs px-3 py-1.5 rounded-lg flex items-center gap-2 shadow-lg">
                <Zap className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                <span>
                  {t('Energi Jajanan', 'Snack Boost')} · <strong className="font-mono-num text-white">{hud.speedBoostTimer}{t('d', 's')}</strong>
                </span>
              </div>
            )}
            {hud.timedRushMission?.status === 'active' && (
              <div className="bg-[#090d16]/95 border border-amber-400/60 text-amber-100 text-xs px-3 py-1.5 rounded-lg flex items-center gap-2 shadow-lg pointer-events-auto">
                <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0 animate-pulse" />
                <span>
                  {hud.timedRushMission.destinationName} ·{' '}
                  <strong className="font-mono-num text-amber-300">
                    {Math.ceil(hud.timedRushMission.timeLeftSec)}s
                  </strong>{' '}
                  (+${hud.timedRushMission.reward})
                </span>
              </div>
            )}
            {hud.missionsActive && hud.activeMission && hud.activeMissionTimeLeft !== null && (
              <div className="bg-[#090d16]/95 border border-yellow-400/50 text-yellow-100 text-xs px-3 py-1.5 rounded-lg flex items-center gap-2 shadow-lg">
                <Clock className="w-3.5 h-3.5 text-yellow-400 shrink-0" />
                <span>
                  {hud.activeMission.title} ·{' '}
                  <strong className="font-mono-num text-yellow-300">{hud.activeMissionTimeLeft}s</strong>
                </span>
              </div>
            )}
            {hud.activeCourierJob && (
              <div className="bg-[#090d16]/95 border border-emerald-400/50 text-white text-xs px-3 py-1.5 rounded-lg flex items-center gap-2 shadow-lg pointer-events-auto">
                <Briefcase className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>
                  {hud.activeCourierJob.jobKind === 'clean_house' || hud.activeCourierJob.jobKind === 'repair_house'
                    ? `${hud.activeCourierJob.title} · ${hud.activeCourierJob.dropoffLabel}`
                    : hud.activeCourierJob.pickedUp
                      ? `${t('Antar ke', 'Deliver to')} ${hud.activeCourierJob.dropoffLabel}`
                      : hud.activeCourierJob.jobKind === 'food_shop'
                        ? t(`Beli ${hud.activeCourierJob.requiredItemName} di kedai mana saja`, `Buy ${hud.activeCourierJob.requiredItemName} at any shop`)
                        : hud.activeCourierJob.jobKind === 'fresh_fish'
                          ? t(`Cari/Beli Ikan ${hud.activeCourierJob.requiredFishRarity}`, `Catch/Buy ${hud.activeCourierJob.requiredFishRarity} Fish`)
                          : `${t('Jemput di', 'Pick up at')} ${hud.activeCourierJob.pickupLabel}`}
                  {' · '}
                  <strong className="text-emerald-400">+${hud.activeCourierJob.reward}</strong>
                </span>
              </div>
            )}
            {hud.hasDeliveryPackage && (
              <div className="bg-amber-500/95 text-slate-950 font-semibold text-xs px-3 py-1.5 rounded-lg flex items-center gap-2 shadow-lg">
                <Package className="w-4 h-4 shrink-0" />
                <span>{t('Antar Paket ke Bengkel Kota', 'Deliver Package to City Workshop')}</span>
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
          <div className="fixed top-3 right-3 z-20 flex flex-col items-end gap-1.5">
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

      {/* Live Incoming Personal City Visit Notification Banner for City Owner */}
      {authUser && incomingVisitRequests.length > 0 && (
        <VisitNotificationBanner
          requests={incomingVisitRequests}
          busyRequestId={visitResponseBusyId}
          isEn={isEn}
          onRespond={(reqId, decision) => void handleRespondToVisitRequest(reqId, decision)}
        />
      )}

      {/* Toast Notification Banner (Top-Center) */}
      {hud?.notification && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none bg-[#0f172a]/95 border border-amber-400/50 text-white px-4 py-2.5 rounded-xl shadow-lg text-xs md:text-sm font-medium flex items-center gap-2 whitespace-nowrap">
          <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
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
            <button
              onClick={() => engineRef.current?.triggerFishingAction()}
              className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold font-display px-6 py-3 rounded-xl shadow-xl text-sm md:text-base flex items-center gap-2 cursor-pointer"
            >
              <Fish className="w-5 h-5" />
              <span>{t('IKAN MENGGIGIT! TEKAN TARIK PANCING SEKARANG!', 'FISH BITING! REEL IT IN NOW!')}</span>
            </button>
          )}

          {/* Multi-Item Interaction Dropdown (Up to 3 Nearest Items) */}
          {hud.fishingState === 'idle' && hud.interactionMenuOpen && hud.nearbyInteractions.length > 1 && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="w-72 max-w-[88vw] bg-[#090d16]/95 border border-amber-400/60 rounded-xl p-2 shadow-2xl space-y-1"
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

              {!hud.inTrain && !hud.inCableCar && !hud.inFerrisWheel && !hud.activeParkRide && (hud.canEnterVehicle || hud.nearbyPrompt || hud.nearbyInteractions.length > 0) && (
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

      {/* Modal: Infinite Live World Map, Place Search, Mode Toggles (Kurir & Misi), & Mission List */}
      {hud && hud.activeModal === 'map' && (() => {
        const px = hud.playerPos.x;
        const pz = hud.playerPos.z;
        const viewCenterX = mapFocusPlace ? mapFocusPlace.x : px;
        const viewCenterZ = mapFocusPlace ? mapFocusPlace.z : pz;
        const { mx: baseMx, mz: baseMz } = getMacroCellCoords(viewCenterX, viewCenterZ);
        const cells = [];
        for (let dz = -2; dz <= 2; dz++) {
          for (let dx = -2; dx <= 2; dx++) {
            cells.push(getMacroCellData(baseMx + dx, baseMz + dz));
          }
        }
        const railPointsStr = RAIL_LOOP_POINTS.map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' ');
        const cableCarPointsStr = CABLE_CAR_LOOP_POINTS.map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' ');
        const worldRivers = buildRiverPolylines(viewCenterX, viewCenterZ, 560);
        const courierTarget = hud.activeCourierJob
          ? hud.activeCourierJob.pickedUp
            ? hud.activeCourierJob.dropoffPos
            : hud.activeCourierJob.pickupPos
          : null;
        const rushTarget =
          hud.timedRushMission?.status === 'active' ? hud.timedRushMission.targetPos : undefined;
        const missionTarget =
          rushTarget || (hud.missionsActive ? hud.activeMission?.targetPos : undefined);

        // Build searchable catalog of all cities, stations, bus stops, parks, shops, and landmarks
        const searchablePlaces: Array<{
          id: string;
          name: string;
          subtitle: string;
          keywords: string;
          x: number;
          z: number;
          color: string;
        }> = [];
        const seenIds = new Set<string>();
        const pushPlace = (item: {
          id: string;
          name: string;
          subtitle: string;
          keywords?: string;
          x: number;
          z: number;
          color: string;
        }) => {
          if (seenIds.has(item.id)) return;
          seenIds.add(item.id);
          searchablePlaces.push({
            ...item,
            keywords: `${item.name} ${item.subtitle} ${item.keywords ?? ''}`.toLowerCase(),
          });
        };

        // 1. Core City Landmarks, Parks, Lakes & Shops
        const coreLandmarks = [
          { id: 'lm_danau_biru', name: t('Danau Biru', 'Blue Lake'), subtitle: '[K0] ' + t('Wisata & Mancing', 'Lake & Fishing'), keywords: 'danau lake air mancing perahu', x: 108, z: 20, color: '#0284c7' },
          { id: 'lm_danau_raya', name: t('Danau Raya (Grand Lake)', 'Grand Lake'), subtitle: '[K0] ' + t('Danau Besar & Dermaga', 'Big Lake & Pier'), keywords: 'danau raya grand lake perahu mancing', x: Math.round((GRAND_LAKE_BOUNDS.minX + GRAND_LAKE_BOUNDS.maxX) * 0.5), z: Math.round((GRAND_LAKE_BOUNDS.minZ + GRAND_LAKE_BOUNDS.maxZ) * 0.5), color: '#0ea5e9' },
          { id: 'lm_wahana', name: t('Taman Wahana Rekreasi', 'Amusement Park'), subtitle: '[K0] ' + t('Bianglala, Komidi Putar, Kora-Kora', 'Ferris Wheel, Carousel, Rides'), keywords: 'wahana rekreasi taman bermain bianglala komidi putar ayunan', x: 73, z: 81, color: '#a855f7' },
          { id: 'lm_camping', name: t('Bumi Perkemahan Sungai', 'River Camping Ground'), subtitle: '[K0] ' + t('Tenda & Api Unggun', 'Tents & Campfire'), keywords: 'kemah camping tenda api unggun sungai', x: Math.round((CAMPING_AREA_BOUNDS.minX + CAMPING_AREA_BOUNDS.maxX) * 0.5), z: Math.round((CAMPING_AREA_BOUNDS.minZ + CAMPING_AREA_BOUNDS.maxZ) * 0.5), color: '#10b981' },
          { id: 'lm_sakura', name: t('Taman Bunga Sakura', 'Sakura Blossom Park'), subtitle: '[K0] ' + t('Taman Sakura & Foto', 'Sakura Garden'), keywords: 'sakura taman bunga park pink', x: Math.round((SAKURA_PARK_BOUNDS.minX + SAKURA_PARK_BOUNDS.maxX) * 0.5), z: Math.round((SAKURA_PARK_BOUNDS.minZ + SAKURA_PARK_BOUNDS.maxZ) * 0.5), color: '#f472b6' },
          { id: 'lm_icecream', name: t('Kedai Ice Cream', 'Ice Cream Parlor'), subtitle: '[K0] ' + t('Kedai Jajanan', 'Sweet Shop'), keywords: 'es krim ice cream kedai toko', x: 17, z: 86, color: '#ec4899' },
          { id: 'lm_cafe', name: t('Kafe & Roti Kota', 'City Cafe & Bakery'), subtitle: '[K0] ' + t('Kafe & Makanan', 'Cafe & Snacks'), keywords: 'kafe cafe kopi roti kedai', x: -17, z: 86, color: '#f59e0b' },
          { id: 'lm_bakso', name: t('Warung Bakso & Mie', 'Meatball & Noodle Stall'), subtitle: '[K0] ' + t('Kuliner Kota', 'Street Food'), keywords: 'bakso mie warung makan kedai', x: 56, z: -20, color: '#ef4444' },
          { id: 'lm_souvenir', name: t('Toko Suvenir & Jajanan', 'Souvenir & Snack Shop'), subtitle: '[K0] ' + t('Toko Taman', 'Park Shop'), keywords: 'suvenir souvenir toko jajanan', x: 56, z: 18, color: '#8b5cf6' },
          { id: 'lm_fish_east', name: t('Toko Ikan Timur', 'East Fish Market'), subtitle: '[K0] ' + t('Jual Hasil Pancing', 'Sell Caught Fish'), keywords: 'ikan fish pasar toko jual', x: 58, z: 52, color: '#38bdf8' },
          { id: 'lm_fish_south', name: t('Toko Ikan Selatan', 'South Fish Market'), subtitle: '[K0] ' + t('Jual Hasil Pancing', 'Sell Caught Fish'), keywords: 'ikan fish pasar toko jual', x: -62, z: 90, color: '#38bdf8' },
          { id: 'lm_showroom', name: t('Showroom Mobil & Motor', 'Vehicle Showroom'), subtitle: '[K0] ' + t('Dealer Kendaraan', 'Car Dealership'), keywords: 'mobil motor showroom toko kendaraan garasi', x: 18, z: -48, color: '#6366f1' },
          { id: 'lm_bengkel', name: t('Bengkel Kota', 'City Workshop'), subtitle: '[K0] ' + t('Servis Kendaraan', 'Vehicle Repair'), keywords: 'bengkel repair servis workshop', x: -22, z: 48, color: '#0ea5e9' },
          { id: 'lm_spbu', name: t('SPBU Kota', 'City Gas Station'), subtitle: '[K0] ' + t('Isi Bahan Bakar', 'Refuel Station'), keywords: 'spbu bensin fuel gas pom', x: -48, z: 22, color: '#f97316' },
          { id: 'lm_minimarket', name: t('Minimarket Barat', 'West Minimarket'), subtitle: '[K0] ' + t('Belanja & Kurir', 'Groceries & Courier'), keywords: 'minimarket toko belanja kurir', x: -82, z: -18, color: '#22c55e' },
          { id: 'lm_helipad', name: t('Helipad Kota Utama', 'Main City Helipad'), subtitle: '[K0] ' + t('Lapangan Helikopter VIP ($3500)', 'VIP Helicopter Pad ($3500)'), keywords: 'helipad helicopter helikopter lapangan terbang udara vip', x: -86, z: 62, color: '#ef4444' },
          { id: 'lm_valley_tunnel', name: t('Terowongan Lembah Gelap', 'Dark Valley Tunnel'), subtitle: '[PORTAL] ' + t('Portal Kota Pribadi & Kota Pemain', 'Personal City & Player Cities Portal'), keywords: 'terowongan lembah gelap tunnel portal kota pribadi valley', x: -115, z: 72, color: '#06b6d4' },
        ];
        coreLandmarks.forEach(pushPlace);

        // 2. Bus Terminals & Halte Bus
        const allBusStops = hud.busDestinations.length ? hud.busDestinations : CORE_BUS_DESTINATIONS;
        for (const stop of allBusStops) {
          pushPlace({
            id: `bus_${stop.id}`,
            name: stop.name,
            subtitle: `[${stop.cityCode}] ${stop.isTerminal ? t('Terminal Bus', 'Bus Terminal') : t('Halte Bus', 'Bus Stop')}`,
            keywords: `bus halte terminal ${stop.cityCode} ${stop.cityName}`,
            x: stop.x,
            z: stop.z,
            color: stop.isTerminal ? '#0ea5e9' : '#22d3ee',
          });
        }

        // 3. Train Stations (All 8 Inter-City Stations)
        for (const st of TRAIN_STATIONS) {
          pushPlace({
            id: `train_${st.id}`,
            name: st.name,
            subtitle: `${st.cityName} · ${t('Stasiun Kereta Api', 'City Train Station')}`,
            keywords: `kereta stasiun train rel ${st.cityName}`,
            x: st.x,
            z: st.z,
            color: '#f59e0b',
          });
        }

        // 4. KRL Gantung Stations
        for (const cs of CABLE_CAR_STATIONS) {
          pushPlace({
            id: `krl_${cs.name}`,
            name: cs.name,
            subtitle: t('Stasiun KRL Gantung / Monorel', 'Sky Monorail Station'),
            keywords: 'krl gantung monorel stasiun sky',
            x: cs.x,
            z: cs.z,
            color: '#22d3ee',
          });
        }

        // 5. Surrounding Infinite Cities (grid around player + origin)
        const { mx: playerMx, mz: playerMz } = getMacroCellCoords(px, pz);
        for (let dz = -3; dz <= 3; dz++) {
          for (let dx = -3; dx <= 3; dx++) {
            const mx = playerMx + dx;
            const mz = playerMz + dz;
            const info = getCityInfo(mx, mz);
            const snowCity = isSnowMacroCell(mx, mz);
            pushPlace({
              id: `city_${mx}_${mz}`,
              name: `[${info.code}] ${info.name}`,
              subtitle: snowCity ? t('Wilayah Kota Salju', 'Snowy City Region') : t('Kota & Distrik', 'City District'),
              keywords: `kota city ${info.code} ${snowCity ? 'salju snow' : ''}`,
              x: mx * 320,
              z: mz * 320,
              color: snowCity ? '#bae6fd' : '#34d399',
            });
          }
        }

        const qTrim = mapSearchQuery.trim().toLowerCase();
        const filteredPlaces = searchablePlaces
          .map((pl) => ({
            ...pl,
            dist: Math.hypot(pl.x - px, pl.z - pz),
          }))
          .filter((pl) => (!qTrim ? true : pl.keywords.includes(qTrim)))
          .sort((a, b) => {
            if (qTrim) {
              const aStarts = a.name.toLowerCase().startsWith(qTrim) ? 0 : 1;
              const bStarts = b.name.toLowerCase().startsWith(qTrim) ? 0 : 1;
              if (aStarts !== bStarts) return aStarts - bStarts;
            }
            return a.dist - b.dist;
          });

        const getCompassDir = (dx: number, dz: number) => {
          const ang = (Math.atan2(dx, -dz) * 180) / Math.PI;
          const norm = (ang + 360) % 360;
          const dirs = isEn
            ? ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
            : ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
          return dirs[Math.round(norm / 45) % 8];
        };

        return (
          <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
            <div className="bg-[#0f172a] border border-white/15 rounded-2xl max-w-3xl w-full p-5 max-h-[88vh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="text-lg font-bold font-display text-white">
                  {t('Peta Dunia Tak Terbatas, Pencarian & Misi', 'Infinite World Map, Search & Quests')}
                </h2>
                <button
                  onClick={() => {
                    setMapFocusPlace(null);
                    engineRef.current?.toggleModal('none');
                  }}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Place Search Bar inside Map */}
              <div className="bg-[#090d16] border border-white/10 rounded-xl p-2.5 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={mapSearchQuery}
                      onChange={(e) => setMapSearchQuery(e.target.value)}
                      onKeyDown={(e) => e.stopPropagation()}
                      placeholder={t(
                        'Cari tempat: kota (K0, N1), taman sakura, danau, kedai, halte bus, stasiun...',
                        'Search places: city (K0, N1), sakura park, lake, shop, bus stop, station...'
                      )}
                      className="w-full pl-9 pr-8 py-2 rounded-lg bg-slate-900 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                    {mapSearchQuery && (
                      <button
                        onClick={() => setMapSearchQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {mapFocusPlace && (
                    <button
                      onClick={() => setMapFocusPlace(null)}
                      className="px-3 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>{t('Posisi Saya', 'My Location')}</span>
                    </button>
                  )}
                </div>

                {(qTrim.length > 0 || mapFocusPlace) && (
                  <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                    {filteredPlaces.length === 0 ? (
                      <div className="col-span-full text-center text-xs text-slate-500 py-2">
                        {t('Tempat tidak ditemukan. Coba kata kunci lain (misal: Sakura, Danau, Bus, KRL, N1).', 'No places found. Try another keyword (e.g., Sakura, Lake, Bus, KRL, N1).')}
                      </div>
                    ) : (
                      filteredPlaces.slice(0, 8).map((place) => {
                        const isSelected = mapFocusPlace?.id === place.id;
                        return (
                          <button
                            key={place.id}
                            onClick={() =>
                              setMapFocusPlace({
                                id: place.id,
                                name: place.name,
                                subtitle: place.subtitle,
                                x: place.x,
                                z: place.z,
                                color: place.color,
                              })
                            }
                            className={`px-2.5 py-1.5 rounded-lg border text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                              isSelected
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
                                <div className="font-semibold truncate">{place.name}</div>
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
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Infinite Live World SVG Map (1040m x 1040m centered on player or searched place) */}
                <div className="bg-[#090d16] border border-white/10 rounded-xl p-3 flex flex-col items-center">
                  <div className="w-full max-w-[360px] aspect-square bg-[#1b3a2a] rounded-lg overflow-hidden border border-white/10">
                    <svg viewBox={`${viewCenterX - 520} ${viewCenterZ - 520} 1040 1040`} className="w-full h-full block">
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
                      {/* Compact Helipad Kota Utama (-86, 62) */}
                      <g>
                        <rect x={-94} y={54} width={16} height={16} rx={2} fill="#1e293b" stroke="#facc15" strokeWidth={2.5} />
                        <text x={-86} y={66} textAnchor="middle" fill="#f8fafc" fontSize={12} fontWeight="bold">H</text>
                      </g>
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

                      {/* Searched / Focused Place Marker + Dashed Guide Line */}
                      {mapFocusPlace && (
                        <g>
                          <line
                            x1={px}
                            y1={pz}
                            x2={mapFocusPlace.x}
                            y2={mapFocusPlace.z}
                            stroke="#fbbf24"
                            strokeWidth={6}
                            strokeDasharray="16 12"
                            strokeOpacity={0.85}
                          />
                          <circle
                            cx={mapFocusPlace.x}
                            cy={mapFocusPlace.z}
                            r={38}
                            fill="none"
                            stroke="#fbbf24"
                            strokeWidth={6}
                          />
                          <circle
                            cx={mapFocusPlace.x}
                            cy={mapFocusPlace.z}
                            r={16}
                            fill={mapFocusPlace.color}
                            stroke="#ffffff"
                            strokeWidth={5}
                          />
                          <text
                            x={mapFocusPlace.x}
                            y={mapFocusPlace.z - 48}
                            textAnchor="middle"
                            fill="#fef08a"
                            fontSize={26}
                            fontWeight="bold"
                          >
                            {mapFocusPlace.name}
                          </text>
                        </g>
                      )}

                      {/* Player Marker */}
                      <circle cx={px} cy={pz} r={24} fill="#38bdf8" stroke="#090d16" strokeWidth={6} />
                    </svg>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-2 text-center">
                    {mapFocusPlace ? (
                      <>
                        {t('Fokus Peta:', 'Map Focus:')}{' '}
                        <strong className="text-amber-300">{mapFocusPlace.name}</strong> (
                        {Math.round(Math.hypot(mapFocusPlace.x - px, mapFocusPlace.z - pz))}m{' '}
                        {getCompassDir(mapFocusPlace.x - px, mapFocusPlace.z - pz)})
                      </>
                    ) : (
                      <>
                        {t('Posisi:', 'Position:')}{' '}
                        <strong className="text-cyan-300">
                          [{hud.currentCityCode}] {hud.currentCityName}
                        </strong>{' '}
                        ({px}, {pz}) · {t('Area Putih = Salju · Kotak Cyan = Terminal Bus', 'White = Snow · Cyan Box = Bus Terminal')}
                      </>
                    )}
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
                          {canAfford ? `Beli $${buyPrice}` : `Kurang ($${buyPrice})`}
                        </button>
                      </div>
                    );
                  })}
                </div>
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
                        : `Beli & Panggil ($${spec.price}) · Berbayar`}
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

              {hud.activeCourierJob?.jobKind === 'food_shop' && !hud.activeCourierJob.pickedUp && (
                <div className="bg-pink-500/15 border border-pink-400/45 rounded-xl px-3.5 py-2.5 text-xs text-pink-100">
                  <div className="font-bold text-pink-300">
                    Order Kurir Aktif: Beli {hud.activeCourierJob.requiredItemName} (+${hud.activeCourierJob.reward})
                  </div>
                  <div className="text-[11px] text-pink-200/80 mt-0.5">
                    Boleh dibeli di kedai mana saja yang menyediakan menu sesuai pesanan!
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[52vh] overflow-y-auto pr-0.5">
                {shop.items.map((item) => {
                  const canAfford = hud.money >= item.price;
                  const refillsStamina =
                    item.id !== 'sv_plush' && item.id !== 'st_shield' && item.id !== 'st_turbo';
                  const matchesOrder =
                    hud.activeCourierJob?.jobKind === 'food_shop' &&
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
                            ? t(`Beli Pesanan ($${item.price})`, `Buy Order ($${item.price})`)
                            : refillsStamina
                              ? t(`Beli & Makan ($${item.price})`, `Buy & Eat ($${item.price})`)
                              : t(`Beli Sekarang ($${item.price})`, `Buy Now ($${item.price})`)
                          : t(`Uang Kurang ($${item.price})`, `Not Enough ($${item.price})`)}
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

      {/* Modal: Bus Transport Mode (Terminal & Halte Bus Jumpto) */}
      {hud && hud.activeModal === 'bus_transport' && (() => {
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
          <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
            <div className="bg-[#0f172a] border border-cyan-400/30 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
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
                  onClick={() => engineRef.current?.toggleModal('none')}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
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
                      ? t(`Berangkat Otomatis ($${TRANSIT_FARES.bus})`, `Auto Depart ($${TRANSIT_FARES.bus})`)
                      : t(`Saldo Kurang (Tarif $${TRANSIT_FARES.bus})`, `Insufficient Funds ($${TRANSIT_FARES.bus})`)}
                  </span>
                </button>
                <button
                  onClick={() => engineRef.current?.toggleModal('none')}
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
                <p><strong className="text-white">E (Interact):</strong> Enter/Exit Vehicles, Sit on Sakura Park Benches, Open Shops, Ride Amusement Park Rides (${TRANSIT_FARES.park_ride}), Train (${TRANSIT_FARES.train}), Sky Monorail (${TRANSIT_FARES.cable_car}), or Bus (${TRANSIT_FARES.bus}).</p>
                <p><strong className="text-white">F (Fish) & Fish Market:</strong> Catch random fish (Small to Giant) and sell them at Fish Market stalls in any city.</p>
                <p><strong className="text-white">Camping & Sakura Park:</strong> Cross the East wooden bridge (Z: 82) for Riverside Camping, or cycle through the blooming Sakura Blossom Park.</p>
                <p><strong className="text-white">Helicopter (Helipad Kota Utama):</strong> Buy ($3500) at Helipad (-86, 62) or Showroom. Hold <strong className="text-sky-300">Space / R</strong> to ascend, <strong className="text-amber-300">Shift / Q</strong> to descend, <strong className="text-white">W/A/S/D</strong> to fly anywhere, and press <strong className="text-white">E</strong> when close to the ground to exit.</p>
                <p><strong className="text-white">C / V / M / Drag Screen:</strong> Switch Camera (C), Hide Character / First-Person POV Cockpit (V), World Map & Quests (M), Rotate Camera 360° (also look left/right inside Ferris Wheel cabin).</p>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs text-slate-300">
                <p><strong className="text-white">W, A, S, D / Panah:</strong> Berjalan (termasuk naik tangga dalam rumah), Mengemudi (lampu depan otomatis malam, lampu rem merah, & sein kuning saat belok), atau menengok kanan-kiri saat naik Bianglala</p>
                <p><strong className="text-white">Spasi (Space):</strong> Melompat (Saat jalan kaki) / Rem Tangan (Saat mengemudi) / Naik Terbang (Helikopter)</p>
                <p><strong className="text-white">Shift:</strong> Berlari Cepat (Sprint) / Turun Terbang (Helikopter)</p>
                <p><strong className="text-white">Helikopter VIP (Helipad -86, 62):</strong> Beli seharga $3500 di Helipad atau Showroom. Tahan <strong className="text-sky-300">Space / R</strong> untuk naik, <strong className="text-amber-300">Shift / Q</strong> untuk turun, <strong className="text-white">W/A/S/D</strong> terbang bebas keliling peta, lalu tekan <strong className="text-white">E</strong> saat rendah untuk keluar.</p>
                <p><strong className="text-white">E (Interaksi):</strong> Masuk/Keluar Kendaraan, Duduk di Bangku Taman Sakura, Buka Toko Ikan, Naik Wahana Bermain (${TRANSIT_FARES.park_ride}), Kereta (${TRANSIT_FARES.train}), KRL Gantung (${TRANSIT_FARES.cable_car}), atau Bus (${TRANSIT_FARES.bus}). Mobil, motor, sepeda & perahu gratis dan otomatis kembali ke posisi awal bila ditinggal 30 detik!</p>
                <p><strong className="text-white">F (Mancing) & Toko Ikan:</strong> Memancing ikan acak (Kecil hingga Sangat Besar) lalu jual di maksimal 2 Toko Ikan di setiap kota.</p>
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
          <IncomingJobOfferBanner
            offer={hud.pendingJobOffer}
            onAccept={() => engineRef.current?.acceptPendingJobOffer()}
            onNext={() => engineRef.current?.declineOrNextJobOffer(false)}
            onDismiss={() => engineRef.current?.declineOrNextJobOffer(true)}
          />
        )}

      {/* Active Home Cleaning / Repair Work Progress Bar */}
      {hud && hud.started && !hud.paused && hud.activeServiceTask && (
        <ServiceTaskOverlay task={hud.activeServiceTask} />
      )}

      {/* Modal: Tasks, Courier Jobs, Home Services, Timed Missions & Stamina Bonuses */}
      {hud && hud.activeModal === 'jobs' && (
        <JobsAndQuestsModal
          hud={hud}
          onClose={() => engineRef.current?.toggleModal('none')}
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
      )}

      {/* Modal: Buyable Residential Houses & Multi-Floor Apartments + Varied Rent */}
      {hud && hud.activeModal === 'properties' && (
        <PropertyPortfolioModal
          hud={hud}
          onClose={() => engineRef.current?.toggleModal('none')}
          onBuyProperty={(kind) => engineRef.current?.buyProperty(kind)}
          onCollectRent={() => engineRef.current?.collectPropertyRent()}
        />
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
                      {authUser.displayName || authUser.email} · Lv.{hud.level} · ${hud.money} (+${hud.bankBalance} Bank)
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

