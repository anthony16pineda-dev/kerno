import React, { useCallback, useEffect, useState } from 'react';
import { AddAppModal } from './components/AddAppModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { SidebarNav } from './components/SidebarNav';
import { ToastStack } from './components/ToastStack';
import { TopShellBar } from './components/TopShellBar';
import { isSimulationMode, kernoApi, setSimulationMode } from './services/api';
import type {
  ActiveTab,
  AddAppInput,
  AppEntry,
  AppProfile,
  DiskAnalysisResult,
  DuplicateScanResult,
  PowerProfileConfig,
  PowerState,
  RamOverview,
  RamPurgeResult,
  RunningWindow,
  SafetyStatus,
  ServiceItem,
  ShellStatus,
  SnapshotEntry,
  StartupItem,
  StorageCleanResult,
  StorageScanResult,
  SystemControlsState,
  SystemMetrics,
  ToastMessage,
} from './types/kerno';
import { formatBytes } from './utils/format';
import { LauncherView } from './views/LauncherView';
import { PowerView } from './views/PowerView';
import { RamView } from './views/RamView';
import { SettingsView } from './views/SettingsView';
import { StorageView } from './views/StorageView';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('launcher');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Live Core Telemetry & Shell
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [controls, setControls] = useState<SystemControlsState | null>(null);
  const [shellStatus, setShellStatus] = useState<ShellStatus | null>(null);
  const [runningWindows, setRunningWindows] = useState<RunningWindow[]>([]);
  const [busyShell, setBusyShell] = useState(false);

  // Apps
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [appModalOpen, setAppModalOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<AppEntry | null>(null);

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

  // Confirmation modal state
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
      }, 4800);
    },
    [],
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
      // Non-fatal background refresh error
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
    } catch (e) {
      pushToast('Error leyendo memoria RAM', String(e), 'danger');
    }
  }, [pushToast]);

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
    } catch (e) {
      pushToast('Error leyendo estado de energía', String(e), 'danger');
    }
  }, [pushToast]);

  const refreshSafety = useCallback(async () => {
    try {
      const [sf, snaps] = await Promise.all([kernoApi.getSafetyStatus(), kernoApi.listSnapshots()]);
      setSafetyStatus(sf);
      setSnapshots(snaps);
    } catch {
      // ignore
    }
  }, []);

  // Initial load + 3-second lightweight live telemetry poll
  useEffect(() => {
    void refreshCore();
    void refreshApps();
    void refreshRam();
    void refreshPower();
    void refreshSafety();

    const timer = window.setInterval(() => {
      void refreshCore();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [refreshCore, refreshApps, refreshRam, refreshPower, refreshSafety]);

  // Lazy scan storage when entering Storage tab for the first time
  useEffect(() => {
    if (activeTab === 'storage' && !storageScan && !scanningStorage) {
      void refreshStorage();
    }
    if (activeTab === 'ram') {
      void refreshRam();
    }
    if (activeTab === 'power') {
      void refreshPower();
    }
    if (activeTab === 'settings') {
      void refreshSafety();
    }
  }, [activeTab, storageScan, scanningStorage, refreshStorage, refreshRam, refreshPower, refreshSafety]);

  // --- Handlers ---

  const handleToggleLauncherMode = async () => {
    const inMode = Boolean(shellStatus?.launcherModeActive);
    if (!inMode) {
      setConfirmState({
        open: true,
        title: 'Activar Modo Launcher (suspender explorer.exe)',
        description:
          'Kerno cerrará suavemente explorer.exe para liberar memoria y pasar a pantalla completa con su propia barra de controles. Puedes volver en cualquier momento con el botón "Volver a Windows" o el atajo de emergencia Ctrl+Alt+Shift+E.',
        confirmLabel: 'Activar Modo Launcher',
        onConfirm: async () => {
          setConfirmState(null);
          setBusyShell(true);
          try {
            const st = await kernoApi.enterLauncherMode();
            setShellStatus(st);
            await refreshCore();
            pushToast(
              'Modo Launcher activado',
              'explorer.exe suspendido de forma segura. Atajo de emergencia: Ctrl+Alt+Shift+E.',
              'success',
            );
          } catch (e) {
            pushToast('No se pudo entrar en Modo Launcher', String(e), 'danger');
          } finally {
            setBusyShell(false);
          }
        },
      });
      return;
    }

    setBusyShell(true);
    try {
      const st = await kernoApi.exitLauncherMode();
      setShellStatus(st);
      await refreshCore();
      pushToast('Escritorio de Windows restaurado', 'explorer.exe volvió a estar activo.', 'success');
    } catch (e) {
      pushToast('Error restaurando explorer.exe', String(e), 'danger');
    } finally {
      setBusyShell(false);
    }
  };

  const handlePowerAction = (action: 'exit_to_explorer' | 'suspend' | 'restart' | 'shutdown') => {
    if (action === 'exit_to_explorer') {
      void (async () => {
        const msg = await kernoApi.executePowerAction(action);
        await refreshCore();
        pushToast('Escritorio restaurado', msg, 'success');
      })();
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
      description:
        'Kerno restaurará automáticamente cualquier servicio pausado antes de completar la acción de energía.',
      confirmLabel: action === 'suspend' ? 'Suspender' : action === 'restart' ? 'Reiniciar' : 'Apagar',
      danger: action !== 'suspend',
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const msg = await kernoApi.executePowerAction(action);
          pushToast('Acción de energía', msg, 'info');
        } catch (e) {
          pushToast('Error de energía', String(e), 'danger');
        }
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
    try {
      const res = await kernoApi.launchApp(entry);
      await Promise.all([refreshCore(), refreshApps(), refreshPower(), refreshRam()]);
      const details: string[] = [];
      if (res.ramFreedMb > 0) details.push(`${res.ramFreedMb} MB RAM liberados`);
      if (res.powerApplied) details.push(`Energía: ${res.powerApplied}`);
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

  const handleToggleFavorite = async (app: AppEntry) => {
    try {
      await kernoApi.updateAppProfile(app.id, !app.favorite, app.profile);
      await refreshApps();
    } catch (e) {
      pushToast('Error guardando favorito', String(e), 'danger');
    }
  };

  const handleAddApp = async (input: AddAppInput) => {
    try {
      const created = await kernoApi.addManualApp(input);
      await refreshApps();
      pushToast('Aplicación agregada', `${created.name} añadida al Launcher.`, 'success');
    } catch (e) {
      pushToast('Error agregando app', String(e), 'danger');
    }
  };

  const handleSaveAppProfile = async (appId: string, favorite: boolean, profile: AppProfile) => {
    try {
      await kernoApi.updateAppProfile(appId, favorite, profile);
      await refreshApps();
      pushToast('Perfil guardado', 'Las reglas de optimización por app se aplicarán al iniciarla.', 'success');
    } catch (e) {
      pushToast('Error guardando perfil', String(e), 'danger');
    }
  };

  const handleRemoveManualApp = async (appId: string) => {
    try {
      await kernoApi.removeManualApp(appId);
      await refreshApps();
      pushToast('Aplicación eliminada del Launcher', undefined, 'info');
    } catch (e) {
      pushToast('Error eliminando app', String(e), 'danger');
    }
  };

  const handleToggleStartup = async (item: StartupItem) => {
    try {
      const msg = await kernoApi.toggleStartupItem(item.id, !item.enabled);
      await Promise.all([refreshRam(), refreshSafety()]);
      pushToast('Inicio de Windows actualizado', msg, 'success');
    } catch (e) {
      pushToast('No se pudo cambiar el elemento de inicio', String(e), 'danger');
    }
  };

  const handleToggleService = async (svc: ServiceItem) => {
    const pause = svc.status === 'En ejecución';
    setBusyService(svc.name);
    try {
      const res = await kernoApi.toggleService(svc.name, pause);
      await Promise.all([refreshRam(), refreshCore(), refreshSafety()]);
      pushToast(pause ? 'Servicio pausado' : 'Servicio restaurado', res.message, 'success');
    } catch (e) {
      pushToast(`No se pudo modificar ${svc.displayName}`, String(e), 'danger');
    } finally {
      setBusyService(null);
    }
  };

  const handleRestoreAllServices = async () => {
    try {
      const count = await kernoApi.restoreAllServices();
      await Promise.all([refreshRam(), refreshCore()]);
      pushToast('Servicios restaurados', `${count} servicios volvieron a su estado activo.`, 'success');
    } catch (e) {
      pushToast('Error restaurando servicios', String(e), 'danger');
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
        `Se liberaron ${formatBytes(res.totalFreedBytes)} (${res.totalFilesRemoved.toLocaleString('es-ES')} archivos).`,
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
          `${formatBytes(res.totalFreedBytes)} liberados${res.restorePointCreated ? ' (con Punto de Restauración previo)' : ''}.`,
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
          'Has incluido categorías de sistema de Windows (como Windows Update o WinSxS vía DISM). Todas son seguras y reversibles, pero recomendamos crear un Punto de Restauración previo.',
        confirmLabel: 'Iniciar limpieza',
        extraCheckboxLabel: 'Crear Punto de Restauración de Windows antes de limpiar (recomendado)',
        extraCheckboxChecked: true,
        onConfirm: (createRp) => {
          setConfirmState(null);
          void runClean(createRp);
        },
      });
    } else {
      void runClean(false);
    }
  };

  const handleAnalyzeDisk = async (rootPath: string) => {
    setAnalyzingDisk(true);
    try {
      const res = await kernoApi.analyzeDisk(rootPath);
      setDiskAnalysis(res);
    } catch (e) {
      pushToast('Error analizando disco', String(e), 'danger');
    } finally {
      setAnalyzingDisk(false);
    }
  };

  const handleScanDuplicates = async (folders: string[], minSizeKb: number) => {
    setScanningDuplicates(true);
    try {
      const res = await kernoApi.scanDuplicates(folders, minSizeKb);
      setDuplicateResult(res);
      pushToast(
        'Escaneo de duplicados listo',
        `${res.groups.length} grupos encontrados (${formatBytes(res.totalWastedBytes)} recuperables).`,
        'info',
      );
    } catch (e) {
      pushToast('Error buscando duplicados', String(e), 'danger');
    } finally {
      setScanningDuplicates(false);
    }
  };

  const handleDeleteDuplicates = async (paths: string[], permanent: boolean) => {
    const execute = async () => {
      setDeletingDuplicates(true);
      try {
        const res = await kernoApi.deleteDuplicates(paths, permanent);
        pushToast(
          res.sentToRecycleBin ? 'Duplicados enviados a la Papelera' : 'Duplicados eliminados',
          `${res.deletedCount} archivos (${formatBytes(res.freedBytes)}).`,
          'success',
        );
        if (duplicateResult) {
          await handleScanDuplicates(duplicateResult.scannedFolders, 1024);
        }
        await refreshCore();
      } catch (e) {
        pushToast('Error eliminando duplicados', String(e), 'danger');
      } finally {
        setDeletingDuplicates(false);
      }
    };

    if (permanent) {
      setConfirmState({
        open: true,
        title: `¿Eliminar permanentemente ${paths.length} archivos?`,
        description:
          'Estos archivos se borrarán directamente sin pasar por la Papelera de reciclaje y no podrán recuperarse.',
        confirmLabel: 'Eliminar permanentemente',
        danger: true,
        onConfirm: () => {
          setConfirmState(null);
          void execute();
        },
      });
    } else {
      void execute();
    }
  };

  const handleSavePowerConfig = async (
    autoSwitch: boolean,
    acProfile: PowerProfileConfig,
    batteryProfile: PowerProfileConfig,
  ) => {
    setSavingPower(true);
    try {
      const st = await kernoApi.updatePowerConfig(autoSwitch, acProfile, batteryProfile);
      setPowerState(st);
      await refreshSafety();
      pushToast('Perfiles de energía guardados', 'Límites de CPU y Turbo Boost aplicados.', 'success');
    } catch (e) {
      pushToast('Error aplicando energía', String(e), 'danger');
    } finally {
      setSavingPower(false);
    }
  };

  const handleSimulateChargerToggle = async () => {
    const st = await kernoApi.simulateChargerToggle();
    setPowerState(st);
    await refreshCore();
    pushToast(
      st.battery.isAcOnline ? 'Cargador conectado (AC)' : 'Desconectado (Batería)',
      st.autoSwitchEnabled
        ? `Cambio automático aplicado: ${st.estimatedTempProfile}.`
        : 'Cambio automático desactivado.',
      'info',
    );
  };

  return (
    <div className="mica-canvas flex h-screen w-screen flex-col overflow-hidden text-[#f3f4f6]">
      <TopShellBar
        shellStatus={shellStatus}
        controls={controls}
        runningWindows={runningWindows}
        onRefreshWindows={() => void kernoApi.listRunningWindows().then(setRunningWindows)}
        onFocusWindow={(hwnd) => void kernoApi.focusWindow(hwnd)}
        onCloseWindow={(hwnd) =>
          void kernoApi.closeWindow(hwnd).then(() => kernoApi.listRunningWindows().then(setRunningWindows))
        }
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
        onPowerAction={handlePowerAction}
        onSimulateChargerToggle={handleSimulateChargerToggle}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <SidebarNav
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          shellStatus={shellStatus}
          metrics={metrics}
          busyShell={busyShell}
          onToggleLauncherMode={handleToggleLauncherMode}
          onQuickPurgeRam={handlePurgeRam}
          purgingRam={purgingRam}
        />

        <main className="flex-1 overflow-y-auto px-6 py-5 lg:px-8 lg:py-6">
          <div className="mx-auto max-w-6xl pb-6">
            {activeTab === 'launcher' && (
              <LauncherView
                apps={apps}
                loading={loadingApps}
                launchingId={launchingId}
                shellStatus={shellStatus}
                onRefresh={refreshApps}
                onLaunch={handleLaunchApp}
                onToggleFavorite={handleToggleFavorite}
                onEditProfile={(app) => {
                  setEditingApp(app);
                  setAppModalOpen(true);
                }}
                onOpenAddModal={() => {
                  setEditingApp(null);
                  setAppModalOpen(true);
                }}
              />
            )}

            {activeTab === 'ram' && (
              <RamView
                overview={ramOverview}
                lastPurge={lastRamPurge}
                purging={purgingRam}
                startupItems={startupItems}
                services={services}
                busyService={busyService}
                onPurgeRam={handlePurgeRam}
                onToggleStartup={handleToggleStartup}
                onToggleService={handleToggleService}
                onRestoreAllServices={handleRestoreAllServices}
              />
            )}

            {activeTab === 'storage' && (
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
                onAnalyzeDisk={handleAnalyzeDisk}
                onScanDuplicates={handleScanDuplicates}
                onDeleteDuplicates={handleDeleteDuplicates}
              />
            )}

            {activeTab === 'power' && (
              <PowerView
                powerState={powerState}
                saving={savingPower}
                onSaveConfig={handleSavePowerConfig}
                onActivateProfile={(id) =>
                  void kernoApi.activatePowerProfile(id).then((st) => {
                    setPowerState(st);
                    pushToast('Perfil de energía activado', st.estimatedTempProfile, 'success');
                  })
                }
                onClearOverride={() =>
                  void kernoApi.clearPowerOverride().then((st) => {
                    setPowerState(st);
                    pushToast('Sobrescritura desactivada', 'Modo automático AC/Batería restaurado.', 'info');
                  })
                }
                onSimulateChargerToggle={handleSimulateChargerToggle}
              />
            )}

            {activeTab === 'settings' && (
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
                  try {
                    await kernoApi.setUiUnloadEnabled(enabled);
                    await refreshCore();
                    pushToast(
                      'Descarga de WebView2 actualizada',
                      enabled ? 'WebView2 se descargará (~5 MB RAM) al abrir apps.' : 'La interfaz permanecerá residente.',
                      'info',
                    );
                  } catch (e) {
                    pushToast('Error guardando preferencia', String(e), 'danger');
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
                  } catch (e) {
                    pushToast('Error creando snapshot', String(e), 'danger');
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
                  } catch (e) {
                    pushToast('Error restaurando snapshot', String(e), 'danger');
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
                  pushToast(
                    next ? 'Modo simulación activado' : 'Modo nativo de Windows activado',
                    undefined,
                    'info',
                  );
                }}
              />
            )}
          </div>
        </main>
      </div>

      <AddAppModal
        open={appModalOpen}
        editingApp={editingApp}
        onClose={() => setAppModalOpen(false)}
        onAddApp={handleAddApp}
        onSaveProfile={handleSaveAppProfile}
        onDeleteManual={handleRemoveManualApp}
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

      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
};
export default App;
