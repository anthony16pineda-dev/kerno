import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pin, PinOff, Play, SlidersHorizontal, Trash2 } from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import { AddAppModal } from './components/AddAppModal';
import { AddDesktopItemModal } from './components/AddDesktopItemModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ControlCenter } from './components/ControlCenter';
import { DesktopCanvas } from './components/DesktopCanvas';
import { DesktopWidgets } from './components/DesktopWidgets';
import { Dock } from './components/Dock';
import { HardwareOsd } from './components/HardwareOsd';
import { LaunchpadOverlay } from './components/LaunchpadOverlay';
import { MenuBar } from './components/MenuBar';
import { SettingsWindow } from './components/SettingsWindow';
import { ToastStack } from './components/ToastStack';
import { isSimulationMode, isTauriRuntime, kernoApi, setSimulationMode } from './services/api';
import type {
  AddAppInput,
  AppEntry,
  AppProfile,
  AppearanceConfig,
  DesktopItem,
  DesktopState,
  DiskAnalysisResult,
  DuplicateScanResult,
  HardwareOsdEvent,
  PowerState,
  RamOverview,
  RamPurgeResult,
  RunningWindow,
  SafetyStatus,
  ServiceItem,
  SettingsSection,
  ShellStatus,
  SnapshotEntry,
  StartupItem,
  StorageCleanResult,
  StorageScanResult,
  SystemControlsState,
  SystemMetrics,
  ToastMessage,
  WallpaperInfo,
} from './types/kerno';
import { formatBytes } from './utils/format';
import { WALLPAPER_URLS } from './constants/wallpapers';
import { AppearanceView } from './views/AppearanceView';
import { FileExplorerWindow } from './views/FileExplorerWindow';
import { PowerView } from './views/PowerView';
import { RamView } from './views/RamView';
import { SettingsView } from './views/SettingsView';
import { StorageView } from './views/StorageView';

const DEFAULT_APPEARANCE: AppearanceConfig = {
  theme: 'dark',
  wallpaperMode: 'windows',
  wallpaperPreset: 'bloom-dark',
  customWallpaperPath: null,
  wallpaperBlur: 0,
  showDesktopWidgets: false,
  dockMagnification: true,
};

const PRESET_URLS = WALLPAPER_URLS;

export const App: React.FC = () => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [osdEvent, setOsdEvent] = useState<HardwareOsdEvent | null>(null);
  const osdTimerRef = useRef<number | null>(null);

  // Desktop UI Overlays (100% empty clean desktop by default!)
  const [launchpadOpen, setLaunchpadOpen] = useState(false);
  const [controlCenterOpen, setControlCenterOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('ram');

  // Listen for native Rust hardware Fn key OSD events (Volume / Brightness)
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlistenFn: (() => void) | null = null;
    void listen<HardwareOsdEvent>('kerno-osd', (event) => {
      if (!active) return;
      const payload = event.payload;
      setOsdEvent(payload);
      setControls((prev) => {
        if (!prev) return prev;
        if (payload.kind === 'volume') {
          return { ...prev, volumePercent: payload.value, isMuted: payload.muted };
        }
        return { ...prev, brightnessPercent: payload.value };
      });
      if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
      osdTimerRef.current = window.setTimeout(() => setOsdEvent(null), 1400);
    }).then((unlisten) => {
      if (active) unlistenFn = unlisten;
      else unlisten();
    });
    return () => {
      active = false;
      if (unlistenFn) unlistenFn();
      if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
    };
  }, []);

  // Native right-click glass context menu for any app (Dock or Launchpad)
  const [appContextMenu, setAppContextMenu] = useState<{
    x: number;
    y: number;
    app: AppEntry;
  } | null>(null);

  // Appearance & Wallpapers
  const [appearance, setAppearance] = useState<AppearanceConfig>(DEFAULT_APPEARANCE);
  const [windowsWallpaper, setWindowsWallpaper] = useState<WallpaperInfo | null>(null);
  const [customWallpaperUrl, setCustomWallpaperUrl] = useState<string | null>(null);

  // Core Telemetry & Shell
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [controls, setControls] = useState<SystemControlsState | null>(null);
  const [shellStatus, setShellStatus] = useState<ShellStatus | null>(null);
  const [runningWindows, setRunningWindows] = useState<RunningWindow[]>([]);

  // Apps
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [appModalOpen, setAppModalOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<AppEntry | null>(null);

  // Interactive Desktop
  const [desktopState, setDesktopState] = useState<DesktopState | null>(null);
  const [desktopModalOpen, setDesktopModalOpen] = useState(false);

  // Multi-window File Explorer (simulated floating windows in browser preview; native WebviewWindows in Tauri)
  const [simExplorerWindows, setSimExplorerWindows] = useState<
    Array<{ id: string; initialPath?: string; zIndex: number }>
  >([]);
  const explorerZRef = useRef(46);

  // RAM
  const [ramOverview, setRamOverview] = useState<RamOverview | null>(null);
  const [lastRamPurge, setLastRamPurge] = useState<RamPurgeResult | null>(null);
  const [purgingRam, setPurgingRam] = useState(false);
  const [startupItems, setStartupItems] = useState<StartupItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [busyService, setBusyService] = useState<string | null>(null);

  // Storage
  const [storageScan, setStorageScan] = useState<StorageScanResult | null>(null);
  const [scanningStorage, setScanningStorage] = useState(false);
  const [cleaningStorage, setCleaningStorage] = useState(false);
  const [lastStorageClean, setLastStorageClean] = useState<StorageCleanResult | null>(null);
  const [diskAnalysis, setDiskAnalysis] = useState<DiskAnalysisResult | null>(null);
  const [analyzingDisk, setAnalyzingDisk] = useState(false);
  const [duplicateResult, setDuplicateResult] = useState<DuplicateScanResult | null>(null);
  const [scanningDuplicates, setScanningDuplicates] = useState(false);
  const [deletingDuplicates, setDeletingDuplicates] = useState(false);

  // Power
  const [powerState, setPowerState] = useState<PowerState | null>(null);
  const [savingPower, setSavingPower] = useState(false);

  // Safety & Snapshots
  const [safetyStatus, setSafetyStatus] = useState<SafetyStatus | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotEntry[]>([]);
  const [busySafety, setBusySafety] = useState<string | null>(null);

  // Confirmation modal
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    danger?: boolean;
    extraCheckboxLabel?: string;
    extraCheckboxChecked?: boolean;
    onConfirm: (extraChecked: boolean) => void;
  } | null>(null);

  const pushToast = useCallback(
    (title: string, description?: string, tone: ToastMessage['tone'] = 'info') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    [],
  );

  // Apply Dark/Light theme attribute to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', appearance.theme);
  }, [appearance.theme]);

  // Global keyboard ergonomics: Space opens Launchpad, Esc dismisses overlays back to clean desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        if (appContextMenu) {
          setAppContextMenu(null);
        } else if (controlCenterOpen) {
          setControlCenterOpen(false);
        } else if (launchpadOpen) {
          setLaunchpadOpen(false);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        }
        return;
      }

      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'e' && !isTauriRuntime()) {
        e.preventDefault();
        const id = `sim_exp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
        explorerZRef.current += 1;
        setSimExplorerWindows((prev) => [...prev, { id, zIndex: explorerZRef.current }]);
        return;
      }

      if (e.code === 'Space' && !inInput && !settingsOpen && !appModalOpen && !confirmState && simExplorerWindows.length === 0) {
        e.preventDefault();
        setControlCenterOpen(false);
        setAppContextMenu(null);
        setLaunchpadOpen((v) => !v);
      }
    };

    const onGlobalClick = () => {
      if (appContextMenu) setAppContextMenu(null);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('click', onGlobalClick);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('click', onGlobalClick);
    };
  }, [appContextMenu, controlCenterOpen, launchpadOpen, settingsOpen, appModalOpen, confirmState, simExplorerWindows.length]);

  const handleOpenFileExplorer = useCallback(
    async (initialPath?: string) => {
      setControlCenterOpen(false);
      setLaunchpadOpen(false);
      if (isTauriRuntime() && !isSimulationMode()) {
        try {
          await kernoApi.openFileExplorer(initialPath);
        } catch (e) {
          pushToast('Error abriendo Explorador', String(e), 'danger');
        }
        return;
      }
      const id = `sim_exp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      explorerZRef.current += 1;
      setSimExplorerWindows((prev) => [
        ...prev,
        { id, initialPath, zIndex: explorerZRef.current },
      ]);
    },
    [pushToast],
  );

  const refreshCore = useCallback(async () => {
    try {
      const [m, c, s, w] = await Promise.all([
        kernoApi.getSystemMetrics(),
        kernoApi.getSystemControls(),
        kernoApi.getShellStatus(),
        kernoApi.listRunningWindows(),
      ]);
      setMetrics(m);
      setControls(c);
      setShellStatus(s);
      setRunningWindows(w);
    } catch {
      // Non-fatal poll
    }
  }, []);

  const refreshApps = useCallback(async () => {
    setLoadingApps(true);
    try {
      const list = await kernoApi.scanApps();
      setApps(list);
    } catch (e) {
      pushToast('Error escaneando aplicaciones', String(e), 'danger');
    } finally {
      setLoadingApps(false);
    }
  }, [pushToast]);

  const refreshRam = useCallback(async () => {
    try {
      const [ov, st, svcs] = await Promise.all([
        kernoApi.getRamOverview(),
        kernoApi.listStartupItems(),
        kernoApi.listServices(),
      ]);
      setRamOverview(ov);
      setStartupItems(st);
      setServices(svcs);
    } catch {
      // ignore
    }
  }, []);

  const refreshStorage = useCallback(async () => {
    setScanningStorage(true);
    try {
      const res = await kernoApi.scanStorage();
      setStorageScan(res);
    } catch (e) {
      pushToast('Error escaneando almacenamiento', String(e), 'danger');
    } finally {
      setScanningStorage(false);
    }
  }, [pushToast]);

  const refreshPower = useCallback(async () => {
    try {
      const p = await kernoApi.getPowerState();
      setPowerState(p);
    } catch {
      // ignore
    }
  }, []);

  const refreshSafety = useCallback(async () => {
    try {
      const [sf, snaps] = await Promise.all([kernoApi.getSafetyStatus(), kernoApi.listSnapshots()]);
      setSafetyStatus(sf);
      setSnapshots(snaps);
    } catch {
      // ignore
    }
  }, []);

  const refreshDesktop = useCallback(async () => {
    try {
      setDesktopState(await kernoApi.getDesktopState());
    } catch {
      // ignore
    }
  }, []);

  // Initial load + 3-second lightweight background telemetry
  useEffect(() => {
    void (async () => {
      try {
        const [appCfg, winWall] = await Promise.all([
          kernoApi.getAppearance(),
          kernoApi.getWindowsWallpaper(),
        ]);
        setAppearance(appCfg);
        setWindowsWallpaper(winWall);
        if (appCfg.wallpaperMode === 'custom' && appCfg.customWallpaperPath) {
          const loaded = await kernoApi.loadCustomWallpaper(appCfg.customWallpaperPath).catch(() => null);
          if (loaded?.dataUrl) setCustomWallpaperUrl(loaded.dataUrl);
        }
      } catch {
        // fallback defaults
      }
    })();

    void refreshCore();
    void refreshApps();
    void refreshRam();
    void refreshPower();
    void refreshSafety();
    void refreshDesktop();

    const timer = window.setInterval(() => {
      void refreshCore();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [refreshCore, refreshApps, refreshRam, refreshPower, refreshSafety, refreshDesktop]);

  // Lazy load section data when SettingsWindow opens
  useEffect(() => {
    if (!settingsOpen) return;
    if (settingsSection === 'storage' && !storageScan && !scanningStorage) {
      void refreshStorage();
    }
    if (settingsSection === 'ram') void refreshRam();
    if (settingsSection === 'power') void refreshPower();
    if (settingsSection === 'security') void refreshSafety();
  }, [
    settingsOpen,
    settingsSection,
    storageScan,
    scanningStorage,
    refreshStorage,
    refreshRam,
    refreshPower,
    refreshSafety,
  ]);

  // Resolve active wallpaper URL cleanly
  const activeWallpaperSrc = useMemo(() => {
    if (appearance.wallpaperMode === 'custom' && customWallpaperUrl) {
      return customWallpaperUrl;
    }
    if (appearance.wallpaperMode === 'windows' && windowsWallpaper?.dataUrl) {
      return windowsWallpaper.dataUrl;
    }
    return PRESET_URLS[appearance.wallpaperPreset] ?? PRESET_URLS['bloom-dark'];
  }, [appearance, windowsWallpaper, customWallpaperUrl]);

  const pinnedApps = useMemo(() => apps.filter((a) => a.favorite), [apps]);

  const activeContextLabel = useMemo(() => {
    if (launchpadOpen) return 'Launchpad';
    if (settingsOpen) return 'Ajustes del Sistema';
    return 'Escritorio';
  }, [launchpadOpen, settingsOpen]);

  // --- Handlers ---

  const handleUpdateAppearance = async (next: AppearanceConfig) => {
    setAppearance(next);
    try {
      await kernoApi.updateAppearance(next);
    } catch {
      // Keep local update
    }
  };

  const handleToggleThemeQuick = () => {
    const nextTheme = appearance.theme === 'dark' ? 'light' : 'dark';
    const nextPreset: AppearanceConfig['wallpaperPreset'] =
      nextTheme === 'dark'
        ? appearance.wallpaperPreset.startsWith('waves')
          ? 'waves-dark'
          : 'bloom-dark'
        : appearance.wallpaperPreset.startsWith('waves')
          ? 'waves-light'
          : 'bloom-light';
    void handleUpdateAppearance({
      ...appearance,
      theme: nextTheme,
      wallpaperPreset: nextPreset,
    });
  };

  const handlePickCustomWallpaper = async (path: string) => {
    try {
      const info = await kernoApi.loadCustomWallpaper(path);
      if (info.dataUrl) {
        setCustomWallpaperUrl(info.dataUrl);
      }
      await handleUpdateAppearance({
        ...appearance,
        wallpaperMode: 'custom',
        customWallpaperPath: path,
      });
      pushToast('Fondo personalizado aplicado', undefined, 'success');
    } catch (e) {
      pushToast('Error cargando imagen', String(e), 'danger');
    }
  };

  const handleOpenSettings = (section?: SettingsSection) => {
    if (section) setSettingsSection(section);
    setLaunchpadOpen(false);
    setControlCenterOpen(false);
    setSettingsOpen(true);
  };

  const handleToggleLauncherMode = () => {
    const inMode = Boolean(shellStatus?.launcherModeActive);
    const isExtreme = shellStatus?.explorerMode === 'kill_explorer';
    if (!inMode) {
      setConfirmState({
        open: true,
        title: isExtreme
          ? 'Activar Modo Launcher Extremo (detener explorer.exe)'
          : 'Activar Modo Launcher (Compatible con teclas Fn OEM)',
        description: isExtreme
          ? 'Kerno cerrará explorer.exe para máximo ahorro de RAM y gestionará las teclas de volumen y brillo de pantalla con su motor nativo. Puedes volver en cualquier momento con Ctrl+Alt+Shift+E.'
          : 'Kerno ocultará la barra de tareas y el escritorio de Windows y recortará la RAM de explorer.exe, manteniendo 100% funcionales las teclas Fn de tu laptop (brillo de teclado, brillo de pantalla y volumen). Puedes volver en cualquier momento con Ctrl+Alt+Shift+E.',
        confirmLabel: 'Activar Modo Launcher',
        onConfirm: async () => {
          setConfirmState(null);
          try {
            const st = await kernoApi.enterLauncherMode();
            setShellStatus(st);
            await refreshCore();
            pushToast(
              'Modo Launcher activado',
              st.explorerMode === 'kill_explorer'
                ? 'explorer.exe detenido. Motor nativo de teclas Fn de Kerno activo.'
                : 'Barra de tareas oculta y RAM recortada. Teclas Fn OEM 100% activas.',
              'success',
            );
          } catch (e) {
            pushToast('No se pudo activar Modo Launcher', String(e), 'danger');
          }
        },
      });
      return;
    }

    void (async () => {
      try {
        const st = await kernoApi.exitLauncherMode();
        setShellStatus(st);
        await refreshCore();
        pushToast('Escritorio de Windows restaurado', 'explorer.exe volvió a estar activo.', 'success');
      } catch (e) {
        pushToast('Error restaurando explorer.exe', String(e), 'danger');
      }
    })();
  };

  const handlePowerAction = (action: 'exit_to_explorer' | 'suspend' | 'restart' | 'shutdown') => {
    if (action === 'exit_to_explorer') {
      void kernoApi.executePowerAction(action).then((msg) => {
        void refreshCore();
        pushToast('Escritorio restaurado', msg, 'success');
      });
      return;
    }
    const titles: Record<string, string> = {
      suspend: '¿Suspender la laptop?',
      restart: '¿Reiniciar Windows 11 ahora?',
      shutdown: '¿Apagar el equipo ahora?',
    };
    setConfirmState({
      open: true,
      title: titles[action],
      description: 'Kerno restaurará automáticamente los servicios pausados antes de continuar.',
      confirmLabel: action === 'suspend' ? 'Suspender' : action === 'restart' ? 'Reiniciar' : 'Apagar',
      danger: action !== 'suspend',
      onConfirm: async () => {
        setConfirmState(null);
        const msg = await kernoApi.executePowerAction(action);
        pushToast('Energía', msg, 'info');
      },
    });
  };

  const handlePurgeRam = async () => {
    setPurgingRam(true);
    try {
      const res = await kernoApi.purgeRam();
      setLastRamPurge(res);
      await Promise.all([refreshCore(), refreshRam()]);
      pushToast('Memoria RAM optimizada', res.message, 'success');
    } catch (e) {
      pushToast('Error liberando RAM', String(e), 'danger');
    } finally {
      setPurgingRam(false);
    }
  };

  const handleLaunchApp = async (entry: AppEntry) => {
    setLaunchingId(entry.id);
    setLaunchpadOpen(false);
    try {
      const res = await kernoApi.launchApp(entry);
      await Promise.all([refreshCore(), refreshApps(), refreshPower(), refreshRam()]);
      const details: string[] = [];
      if (res.ramFreedMb > 0) details.push(`${res.ramFreedMb} MB RAM liberados`);
      if (res.powerApplied) details.push(res.powerApplied);
      pushToast(
        `Iniciando ${res.appName}`,
        details.length > 0 ? `${details.join(' · ')}. ${res.message}` : res.message,
        'success',
      );
    } catch (e) {
      pushToast(`No se pudo iniciar ${entry.name}`, String(e), 'danger');
    } finally {
      setLaunchingId(null);
    }
  };

  const handleAppContextMenu = (e: React.MouseEvent, app: AppEntry) => {
    e.preventDefault();
    e.stopPropagation();
    setAppContextMenu({
      x: Math.min(e.clientX, window.innerWidth - 220),
      y: Math.min(e.clientY, window.innerHeight - 175),
      app,
    });
  };

  const handleToggleDockPin = async (app: AppEntry) => {
    try {
      await kernoApi.updateAppProfile(app.id, !app.favorite, app.profile);
      await refreshApps();
      pushToast(
        app.favorite ? 'Quitado del Dock' : 'Fijado en el Dock',
        app.name,
        'info',
      );
    } catch (e) {
      pushToast('Error actualizando Dock', String(e), 'danger');
    }
  };

  const handleQuickClean = async () => {
    setCleaningStorage(true);
    try {
      const res = await kernoApi.runQuickClean();
      setLastStorageClean(res);
      await Promise.all([refreshStorage(), refreshCore()]);
      pushToast(
        'Limpieza Rápida completada',
        `${formatBytes(res.totalFreedBytes)} liberados (${res.totalFilesRemoved.toLocaleString('es-ES')} archivos).`,
        'success',
      );
    } catch (e) {
      pushToast('Error en Limpieza Rápida', String(e), 'danger');
    } finally {
      setCleaningStorage(false);
    }
  };

  const handleCleanSelected = (categoryIds: string[], includesSystem: boolean) => {
    const runClean = async (withRestorePoint: boolean) => {
      setCleaningStorage(true);
      try {
        const res = await kernoApi.cleanStorage(categoryIds, withRestorePoint);
        setLastStorageClean(res);
        await Promise.all([refreshStorage(), refreshCore(), refreshSafety()]);
        pushToast(
          'Limpieza completada',
          `${formatBytes(res.totalFreedBytes)} liberados${res.restorePointCreated ? ' (con Punto de Restauración)' : ''}.`,
          'success',
        );
      } catch (e) {
        pushToast('Error durante la limpieza', String(e), 'danger');
      } finally {
        setCleaningStorage(false);
      }
    };

    if (includesSystem) {
      setConfirmState({
        open: true,
        title: 'Confirmar limpieza profunda del sistema',
        description:
          'Has incluido categorías del sistema (Windows Update / WinSxS vía DISM). Recomendamos crear un Punto de Restauración previo.',
        confirmLabel: 'Limpiar ahora',
        extraCheckboxLabel: 'Crear Punto de Restauración de Windows antes de limpiar',
        extraCheckboxChecked: true,
        onConfirm: (rp) => {
          setConfirmState(null);
          void runClean(rp);
        },
      });
    } else {
      void runClean(false);
    }
  };

  const handleSimulateChargerToggle = async () => {
    const st = await kernoApi.simulateChargerToggle();
    setPowerState(st);
    await refreshCore();
    pushToast(
      st.battery.isAcOnline ? 'Cargador conectado (AC)' : 'En batería (DC)',
      st.autoSwitchEnabled ? `Perfil aplicado: ${st.estimatedTempProfile}` : undefined,
      'info',
    );
  };

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden">
      {/* Live Wallpaper Layer */}
      <div
        className={`pointer-events-none fixed inset-0 z-0 overflow-hidden transition-colors duration-300 ${
          appearance.theme === 'light' ? 'bg-[#e3ecf6]' : 'bg-[#10131a]'
        }`}
      >
        <img
          src={activeWallpaperSrc}
          alt=""
          draggable={false}
          style={{
            filter: appearance.wallpaperBlur > 0 ? `blur(${appearance.wallpaperBlur}px)` : undefined,
            transform: appearance.wallpaperBlur > 0 ? 'scale(1.06)' : 'scale(1.005)',
          }}
          className="h-full w-full object-cover transition-all duration-500 ease-out"
        />
      </div>

      {/* Ultra-slim 32px macOS-style Top Menu Bar */}
      <MenuBar
        activeContextLabel={activeContextLabel}
        shellStatus={shellStatus}
        controls={controls}
        controlCenterOpen={controlCenterOpen}
        onToggleControlCenter={() => setControlCenterOpen((v) => !v)}
        onOpenSettings={() => handleOpenSettings()}
        onOpenLaunchpad={() => {
          setSettingsOpen(false);
          setControlCenterOpen(false);
          setLaunchpadOpen(true);
        }}
        onToggleLauncherMode={handleToggleLauncherMode}
        onPowerAction={handlePowerAction}
      />

      {/* Interactive Desktop Surface */}
      <main className="relative z-10 flex-1 overflow-hidden">
        <DesktopCanvas
          state={desktopState}
          onDismissOverlays={() => {
            if (controlCenterOpen) setControlCenterOpen(false);
            if (appContextMenu) setAppContextMenu(null);
          }}
          onOpenItem={async (item: DesktopItem) => {
            try {
              const res = await kernoApi.openDesktopItem(item);
              if (res.action === 'open_folder') {
                await handleOpenFileExplorer(res.path);
              } else {
                pushToast(item.label, res.message, 'success');
              }
            } catch (e) {
              pushToast(`No se pudo abrir ${item.label}`, String(e), 'danger');
            }
          }}
          onOpenLocation={(path) => {
            void handleOpenFileExplorer(path);
          }}
          onAddPaths={async (paths) => {
            try {
              const next = await kernoApi.addDesktopPaths(paths);
              setDesktopState(next);
              pushToast(
                'Agregado al escritorio',
                paths.length === 1 ? paths[0].split(/[\\/]/).pop() : `${paths.length} elementos fijados`,
                'success',
              );
            } catch (e) {
              pushToast('Error fijando elementos', String(e), 'danger');
            }
          }}
          onRemoveItem={async (item) => {
            try {
              const next = await kernoApi.removeDesktopItem(item.id, item.targetPath);
              setDesktopState(next);
              pushToast(
                item.isSyncedFromWindows ? 'Ocultado del escritorio' : 'Quitado del escritorio',
                'El archivo original permanece intacto en el disco.',
                'info',
              );
            } catch (e) {
              pushToast('Error quitando elemento', String(e), 'danger');
            }
          }}
          onRenameItem={async (id, newLabel) => {
            try {
              setDesktopState(await kernoApi.renameDesktopItem(id, newLabel));
              pushToast('Etiqueta actualizada', newLabel, 'success');
            } catch (e) {
              pushToast('Error renombrando etiqueta', String(e), 'danger');
            }
          }}
          onReorderItems={async (orderedIds) => {
            try {
              setDesktopState(await kernoApi.reorderDesktopItems(orderedIds));
            } catch {
              // ignore
            }
          }}
          onToggleSyncWindows={async () => {
            const nextSync = !(desktopState?.syncWindowsDesktop ?? false);
            const next = await kernoApi.setDesktopSettings(
              nextSync,
              desktopState?.singleClickOpen ?? false,
            );
            setDesktopState(next);
            pushToast(
              nextSync ? 'Escritorio de Windows sincronizado' : 'Sincronización oculta',
              undefined,
              'info',
            );
          }}
          onRequestAddModal={() => setDesktopModalOpen(true)}
          onOpenExplorer={() => {
            void handleOpenFileExplorer();
          }}
          onOpenAppearance={() => handleOpenSettings('appearance')}
          onLoadProperties={(item) =>
            kernoApi.getDesktopItemProperties(
              item.targetPath,
              item.label,
              item.kind,
              item.isSyncedFromWindows,
            )
          }
        />

        {appearance.showDesktopWidgets && !launchpadOpen && !settingsOpen && (
          <DesktopWidgets
            metrics={metrics}
            powerState={powerState}
            purgingRam={purgingRam}
            onPurgeRam={handlePurgeRam}
            onOpenSection={(sec) => handleOpenSettings(sec)}
          />
        )}
      </main>

      {/* macOS/Win11 Floating Control Center */}
      <ControlCenter
        open={controlCenterOpen}
        onClose={() => setControlCenterOpen(false)}
        controls={controls}
        metrics={metrics}
        powerState={powerState}
        shellStatus={shellStatus}
        appearance={appearance}
        purgingRam={purgingRam}
        onVolumeChange={(v) =>
          void kernoApi.setVolume(v).then((val) =>
            setControls((prev) => (prev ? { ...prev, volumePercent: val, isMuted: false } : prev)),
          )
        }
        onMuteToggle={() => {
          if (!controls) return;
          void kernoApi.setMute(!controls.isMuted).then((m) =>
            setControls((prev) => (prev ? { ...prev, isMuted: m } : prev)),
          );
        }}
        onBrightnessChange={(b) =>
          void kernoApi.setBrightness(b).then((val) =>
            setControls((prev) => (prev ? { ...prev, brightnessPercent: val } : prev)),
          )
        }
        onToggleTheme={handleToggleThemeQuick}
        onToggleLauncherMode={handleToggleLauncherMode}
        onPurgeRam={handlePurgeRam}
        onOpenSettingsSection={(sec) => handleOpenSettings(sec)}
        onSimulateChargerToggle={handleSimulateChargerToggle}
        onControlsRefresh={() => void refreshCore()}
        onNotify={pushToast}
      />

      {/* Full-Screen macOS Launchpad Overlay */}
      <LaunchpadOverlay
        open={launchpadOpen}
        apps={apps}
        loading={loadingApps}
        launchingId={launchingId}
        onClose={() => setLaunchpadOpen(false)}
        onRefresh={refreshApps}
        onLaunch={handleLaunchApp}
        onAppContextMenu={handleAppContextMenu}
        onOpenAddModal={() => {
          setEditingApp(null);
          setAppModalOpen(true);
        }}
      />

      {/* Floating macOS System Settings / Windows 11 Optimizer Window */}
      <SettingsWindow
        open={settingsOpen}
        activeSection={settingsSection}
        onSelectSection={setSettingsSection}
        onClose={() => setSettingsOpen(false)}
      >
        {settingsSection === 'ram' && (
          <RamView
            overview={ramOverview}
            lastPurge={lastRamPurge}
            purging={purgingRam}
            startupItems={startupItems}
            services={services}
            busyService={busyService}
            onPurgeRam={handlePurgeRam}
            onToggleStartup={async (item) => {
              try {
                const msg = await kernoApi.toggleStartupItem(item.id, !item.enabled);
                await Promise.all([refreshRam(), refreshSafety()]);
                pushToast('Inicio actualizado', msg, 'success');
              } catch (e) {
                pushToast('Error cambiando inicio', String(e), 'danger');
              }
            }}
            onToggleService={async (svc) => {
              const pause = svc.status === 'En ejecución';
              setBusyService(svc.name);
              try {
                const res = await kernoApi.toggleService(svc.name, pause);
                await Promise.all([refreshRam(), refreshCore(), refreshSafety()]);
                pushToast(pause ? 'Servicio pausado' : 'Servicio restaurado', res.message, 'success');
              } catch (e) {
                pushToast(`Error en ${svc.displayName}`, String(e), 'danger');
              } finally {
                setBusyService(null);
              }
            }}
            onRestoreAllServices={async () => {
              const count = await kernoApi.restoreAllServices();
              await Promise.all([refreshRam(), refreshCore()]);
              pushToast('Servicios restaurados', `${count} servicios activos nuevamente.`, 'success');
            }}
          />
        )}

        {settingsSection === 'storage' && (
          <StorageView
            scanResult={storageScan}
            scanning={scanningStorage}
            cleaning={cleaningStorage}
            lastClean={lastStorageClean}
            diskAnalysis={diskAnalysis}
            analyzingDisk={analyzingDisk}
            duplicateResult={duplicateResult}
            scanningDuplicates={scanningDuplicates}
            deletingDuplicates={deletingDuplicates}
            onRescanStorage={refreshStorage}
            onRunQuickClean={handleQuickClean}
            onUpdateQuickPreset={(ids) =>
              void kernoApi.updateQuickCleanPreset(ids).then(() => refreshStorage())
            }
            onCleanSelected={handleCleanSelected}
            onAnalyzeDisk={async (rootPath) => {
              setAnalyzingDisk(true);
              try {
                setDiskAnalysis(await kernoApi.analyzeDisk(rootPath));
              } catch (e) {
                pushToast('Error analizando disco', String(e), 'danger');
              } finally {
                setAnalyzingDisk(false);
              }
            }}
            onScanDuplicates={async (folders, minSizeKb) => {
              setScanningDuplicates(true);
              try {
                const res = await kernoApi.scanDuplicates(folders, minSizeKb);
                setDuplicateResult(res);
                pushToast(
                  'Duplicados encontrados',
                  `${res.groups.length} grupos (${formatBytes(res.totalWastedBytes)} recuperables).`,
                  'info',
                );
              } catch (e) {
                pushToast('Error buscando duplicados', String(e), 'danger');
              } finally {
                setScanningDuplicates(false);
              }
            }}
            onDeleteDuplicates={async (paths, permanent) => {
              setDeletingDuplicates(true);
              try {
                const res = await kernoApi.deleteDuplicates(paths, permanent);
                pushToast(
                  res.sentToRecycleBin ? 'Enviados a la Papelera' : 'Duplicados eliminados',
                  `${res.deletedCount} archivos (${formatBytes(res.freedBytes)}).`,
                  'success',
                );
                if (duplicateResult) {
                  setDuplicateResult(await kernoApi.scanDuplicates(duplicateResult.scannedFolders, 1024));
                }
                await refreshCore();
              } finally {
                setDeletingDuplicates(false);
              }
            }}
          />
        )}

        {settingsSection === 'power' && (
          <PowerView
            powerState={powerState}
            saving={savingPower}
            onSaveConfig={async (autoSwitch, acProfile, batteryProfile) => {
              setSavingPower(true);
              try {
                setPowerState(await kernoApi.updatePowerConfig(autoSwitch, acProfile, batteryProfile));
                await refreshSafety();
                pushToast('Perfiles de energía guardados', 'CPU y Turbo Boost aplicados.', 'success');
              } catch (e) {
                pushToast('Error guardando energía', String(e), 'danger');
              } finally {
                setSavingPower(false);
              }
            }}
            onActivateProfile={(id) =>
              void kernoApi.activatePowerProfile(id).then((st) => {
                setPowerState(st);
                pushToast('Perfil activado', st.estimatedTempProfile, 'success');
              })
            }
            onClearOverride={() =>
              void kernoApi.clearPowerOverride().then((st) => {
                setPowerState(st);
                pushToast('Modo automático AC/Batería restaurado', undefined, 'info');
              })
            }
            onSimulateChargerToggle={handleSimulateChargerToggle}
          />
        )}

        {settingsSection === 'appearance' && (
          <AppearanceView
            appearance={appearance}
            windowsWallpaper={windowsWallpaper}
            syncWindowsDesktop={desktopState?.syncWindowsDesktop ?? false}
            singleClickOpen={desktopState?.singleClickOpen ?? false}
            onUpdate={handleUpdateAppearance}
            onPickCustomWallpaper={handlePickCustomWallpaper}
            onUpdateDesktopSettings={async (syncWin, singleClick) => {
              const next = await kernoApi.setDesktopSettings(syncWin, singleClick);
              setDesktopState(next);
              pushToast('Preferencias de escritorio actualizadas', undefined, 'success');
            }}
          />
        )}

        {settingsSection === 'security' && (
          <SettingsView
            shellStatus={shellStatus}
            safetyStatus={safetyStatus}
            snapshots={snapshots}
            busyAction={busySafety}
            onToggleStartupShell={async (enabled) => {
              setBusySafety('startup_shell');
              try {
                const msg = await kernoApi.setStartupShell(enabled);
                await Promise.all([refreshCore(), refreshSafety()]);
                pushToast('Arranque en Modo Launcher', msg, 'success');
              } catch (e) {
                pushToast('Error configurando arranque', String(e), 'danger');
              } finally {
                setBusySafety(null);
              }
            }}
            onToggleUiUnload={async (enabled) => {
              await kernoApi.setUiUnloadEnabled(enabled);
              await refreshCore();
              pushToast(
                'WebView2 actualizado',
                enabled ? 'Se descargará (~5 MB RAM) al abrir apps.' : 'Interfaz siempre residente.',
                'info',
              );
            }}
            onChangeExplorerMode={async (mode) => {
              try {
                const st = await kernoApi.setExplorerMode(mode);
                setShellStatus(st);
                pushToast(
                  'Modo Launcher actualizado',
                  mode === 'oem_compatible'
                    ? 'Compatible OEM: mantiene 100% activas las teclas Fn y el brillo de teclado.'
                    : 'Modo Extremo: detiene explorer.exe y activa el motor nativo Fn de Kerno.',
                  'success',
                );
              } catch (e) {
                pushToast('Error guardando modo de escritorio', String(e), 'danger');
              }
            }}
            onInstallElevatedTask={async () => {
              setBusySafety('elevated_task');
              try {
                const msg = await kernoApi.installElevatedTask();
                await Promise.all([refreshCore(), refreshSafety()]);
                pushToast('Elevación silenciosa lista', msg, 'success');
              } catch (e) {
                pushToast('Error instalando tarea elevada', String(e), 'danger');
              } finally {
                setBusySafety(null);
              }
            }}
            onCreateRestorePoint={async () => {
              setBusySafety('restore_point');
              try {
                const msg = await kernoApi.createRestorePoint();
                await refreshSafety();
                pushToast('Punto de Restauración', msg, 'success');
              } catch (e) {
                pushToast('No se pudo crear el Punto de Restauración', String(e), 'danger');
              } finally {
                setBusySafety(null);
              }
            }}
            onCreateSnapshot={async () => {
              setBusySafety('create_snapshot');
              try {
                const snap = await kernoApi.createSnapshot();
                await refreshSafety();
                pushToast('Snapshot JSON creado', snap.label, 'success');
              } finally {
                setBusySafety(null);
              }
            }}
            onRestoreSnapshot={async (id) => {
              setBusySafety(id);
              try {
                const msg = await kernoApi.restoreSnapshot(id);
                await Promise.all([refreshRam(), refreshPower(), refreshSafety(), refreshCore()]);
                pushToast('Snapshot restaurado', msg, 'success');
              } finally {
                setBusySafety(null);
              }
            }}
            onToggleSimulationMode={() => {
              const next = setSimulationMode(!isSimulationMode());
              void refreshCore();
              void refreshApps();
              void refreshRam();
              void refreshPower();
              void refreshSafety();
              pushToast(next ? 'Modo simulación activado' : 'Modo nativo Windows activado', undefined, 'info');
            }}
          />
        )}
      </SettingsWindow>

      {/* Multi-Window File Explorer instances (Simulation Mode) */}
      {simExplorerWindows.map((win, idx) => (
        <FileExplorerWindow
          key={win.id}
          initialPath={win.initialPath}
          windowIndex={idx}
          zIndex={win.zIndex}
          onFocus={() => {
            explorerZRef.current += 1;
            const nextZ = explorerZRef.current;
            setSimExplorerWindows((prev) =>
              prev.map((w) => (w.id === win.id ? { ...w, zIndex: nextZ } : w)),
            );
          }}
          onClose={() => setSimExplorerWindows((prev) => prev.filter((w) => w.id !== win.id))}
          onOpenNewWindow={(p) => void handleOpenFileExplorer(p)}
          onPinnedToDesktop={() => void refreshDesktop()}
          onNotify={pushToast}
        />
      ))}

      {/* Floating macOS Liquid Glass Dock */}
      <Dock
        pinnedApps={pinnedApps}
        runningWindows={runningWindows}
        shellStatus={shellStatus}
        launchpadOpen={launchpadOpen}
        settingsOpen={settingsOpen}
        explorerOpen={simExplorerWindows.length > 0}
        magnificationEnabled={appearance.dockMagnification}
        cleaningStorage={cleaningStorage}
        onToggleLaunchpad={() => {
          setControlCenterOpen(false);
          setSettingsOpen(false);
          setLaunchpadOpen((v) => !v);
        }}
        onOpenExplorer={() => void handleOpenFileExplorer()}
        onLaunchApp={handleLaunchApp}
        onAppContextMenu={handleAppContextMenu}
        onFocusWindow={(hwnd) => void kernoApi.focusWindow(hwnd)}
        onCloseWindow={(hwnd) =>
          void kernoApi.closeWindow(hwnd).then(() => kernoApi.listRunningWindows().then(setRunningWindows))
        }
        onOpenSettings={(sec) => {
          if (settingsOpen && !sec) {
            setSettingsOpen(false);
          } else {
            handleOpenSettings(sec);
          }
        }}
        onQuickClean={handleQuickClean}
        onToggleLauncherMode={handleToggleLauncherMode}
      />

      {/* Native Right-Click Glass Context Menu for Apps (Dock & Launchpad) */}
      {appContextMenu && (
        <div
          id="menu-app-context"
          style={{ left: appContextMenu.x, top: appContextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="os-popover animate-os-pop fixed z-50 w-52 rounded-xl p-1.5 text-[12.5px] select-none"
        >
          <div className="truncate px-2.5 py-1 text-[11px] font-semibold text-[var(--os-text-muted)]">
            {appContextMenu.app.name}
          </div>

          <button
            type="button"
            onClick={() => {
              const target = appContextMenu.app;
              setAppContextMenu(null);
              void handleLaunchApp(target);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white transition-colors"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Abrir</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const target = appContextMenu.app;
              setAppContextMenu(null);
              void handleToggleDockPin(target);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white transition-colors"
          >
            {appContextMenu.app.favorite ? (
              <>
                <PinOff className="h-3.5 w-3.5" />
                <span>Quitar del Dock</span>
              </>
            ) : (
              <>
                <Pin className="h-3.5 w-3.5" />
                <span>Fijar en el Dock</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={async () => {
              const target = appContextMenu.app;
              setAppContextMenu(null);
              try {
                await kernoApi.addDesktopItem(target.executable, {
                  label: target.name,
                  kind: 'app',
                  appId: target.id,
                });
                await refreshDesktop();
                pushToast('Fijado en el escritorio', target.name, 'success');
              } catch (e) {
                pushToast('Error fijando app', String(e), 'danger');
              }
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white transition-colors"
          >
            <Pin className="h-3.5 w-3.5" />
            <span>Fijar en el escritorio</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const target = appContextMenu.app;
              setAppContextMenu(null);
              setEditingApp(target);
              setAppModalOpen(true);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white transition-colors"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Perfil Turbo / RAM...</span>
          </button>

          {appContextMenu.app.source === 'manual' && (
            <>
              <div className="my-1 h-px bg-[var(--os-divider)]" />
              <button
                type="button"
                onClick={async () => {
                  const id = appContextMenu.app.id;
                  setAppContextMenu(null);
                  await kernoApi.removeManualApp(id);
                  await refreshApps();
                  pushToast('Aplicación eliminada', undefined, 'info');
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--os-danger)] hover:bg-[var(--os-danger)] hover:text-white transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Eliminar</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Add App / Edit App Profile Modal */}
      <AddAppModal
        open={appModalOpen}
        editingApp={editingApp}
        onClose={() => setAppModalOpen(false)}
        onAddApp={async (input: AddAppInput, pinToDesktop?: boolean) => {
          const created = await kernoApi.addManualApp(input);
          if (pinToDesktop) {
            await kernoApi.addDesktopItem(created.executable, {
              label: created.name,
              kind: 'app',
              appId: created.id,
            });
            await refreshDesktop();
          }
          await refreshApps();
          pushToast(
            'Aplicación agregada',
            pinToDesktop
              ? `${created.name} añadida al Launchpad y al escritorio.`
              : `${created.name} lista en el Launchpad.`,
            'success',
          );
        }}
        onSaveProfile={async (appId: string, favorite: boolean, profile: AppProfile) => {
          await kernoApi.updateAppProfile(appId, favorite, profile);
          await refreshApps();
          pushToast('Perfil guardado', 'Optimización aplicada para esta aplicación.', 'success');
        }}
        onDeleteManual={async (appId: string) => {
          await kernoApi.removeManualApp(appId);
          await refreshApps();
          pushToast('Aplicación eliminada', undefined, 'info');
        }}
      />

      {/* Add Desktop Item Modal (Apps / Documents / Folders) */}
      <AddDesktopItemModal
        open={desktopModalOpen}
        apps={apps}
        onClose={() => setDesktopModalOpen(false)}
        onAdd={async (targetPath, opts) => {
          await kernoApi.addDesktopItem(targetPath, opts);
          await refreshDesktop();
          pushToast('Fijado en el escritorio', opts?.label ?? targetPath.split(/[\\/]/).pop(), 'success');
        }}
      />

      {confirmState && (
        <ConfirmDialog
          open={confirmState.open}
          title={confirmState.title}
          description={confirmState.description}
          confirmLabel={confirmState.confirmLabel}
          danger={confirmState.danger}
          extraCheckboxLabel={confirmState.extraCheckboxLabel}
          extraCheckboxChecked={confirmState.extraCheckboxChecked}
          onExtraCheckboxChange={(checked) =>
            setConfirmState((prev) => (prev ? { ...prev, extraCheckboxChecked: checked } : null))
          }
          onConfirm={() => confirmState.onConfirm(Boolean(confirmState.extraCheckboxChecked))}
          onCancel={() => setConfirmState(null)}
        />
      )}

      <HardwareOsd event={osdEvent} />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
};

export default App;
