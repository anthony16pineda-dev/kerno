import { invoke } from '@tauri-apps/api/core';
import type {
  AddAppInput,
  AppEntry,
  AppProfile,
  AppearanceConfig,
  DiskAnalysisResult,
  DuplicateDeleteResult,
  DuplicateScanResult,
  LaunchResult,
  PowerProfileConfig,
  PowerState,
  RamOverview,
  RamPurgeResult,
  RunningWindow,
  SafetyStatus,
  ServiceActionResult,
  ServiceItem,
  ShellStatus,
  SnapshotEntry,
  StartupItem,
  StorageCleanResult,
  StorageScanResult,
  SystemControlsState,
  SystemMetrics,
  WallpaperInfo,
} from '../types/kerno';
import { mockEngine } from './mockEngine';

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);
}

let forceSimulationMode = !isTauriRuntime();

export function isSimulationMode(): boolean {
  return forceSimulationMode || !isTauriRuntime();
}

export function setSimulationMode(enabled: boolean): boolean {
  if (!isTauriRuntime()) {
    forceSimulationMode = true;
    return true;
  }
  forceSimulationMode = enabled;
  return forceSimulationMode;
}

async function call<T>(cmd: string, args: Record<string, unknown> | undefined, mockFn: () => Promise<T>): Promise<T> {
  if (isSimulationMode()) {
    return mockFn();
  }
  return invoke<T>(cmd, args);
}

export const kernoApi = {
  getSystemMetrics: () =>
    call<SystemMetrics>('get_system_metrics', undefined, () => mockEngine.getSystemMetrics()),

  getSystemControls: () =>
    call<SystemControlsState>('get_system_controls', undefined, () => mockEngine.getSystemControls()),

  setVolume: (percent: number) =>
    call<number>('set_volume', { percent }, () => mockEngine.setVolume(percent)),

  setMute: (muted: boolean) =>
    call<boolean>('set_mute', { muted }, () => mockEngine.setMute(muted)),

  setBrightness: (percent: number) =>
    call<number>('set_brightness', { percent }, () => mockEngine.setBrightness(percent)),

  getShellStatus: () =>
    call<ShellStatus>('get_shell_status', undefined, () => mockEngine.getShellStatus()),

  enterLauncherMode: () =>
    call<ShellStatus>('enter_launcher_mode', undefined, () => mockEngine.enterLauncherMode()),

  exitLauncherMode: () =>
    call<ShellStatus>('exit_launcher_mode', undefined, () => mockEngine.exitLauncherMode()),

  setUiUnloadEnabled: (enabled: boolean) =>
    call<boolean>('set_ui_unload_enabled', { enabled }, () => mockEngine.setUiUnloadEnabled(enabled)),

  setExplorerMode: (mode: 'oem_compatible' | 'kill_explorer') =>
    call<ShellStatus>('set_explorer_mode', { mode }, () => mockEngine.setExplorerMode(mode)),

  listRunningWindows: () =>
    call<RunningWindow[]>('list_running_windows', undefined, () => mockEngine.listRunningWindows()),

  focusWindow: (hwnd: number) =>
    call<void>('focus_window', { hwnd }, () => mockEngine.focusWindow(hwnd)),

  closeWindow: (hwnd: number) =>
    call<void>('close_window', { hwnd }, () => mockEngine.closeWindow(hwnd)),

  executePowerAction: (action: 'exit_to_explorer' | 'suspend' | 'restart' | 'shutdown') =>
    call<string>('execute_power_action', { action }, () => mockEngine.executePowerAction(action)),

  // Apps
  scanApps: () =>
    call<AppEntry[]>('scan_apps', undefined, () => mockEngine.scanApps()),

  addManualApp: (input: AddAppInput) =>
    call<AppEntry>('add_manual_app', { input }, () => mockEngine.addManualApp(input)),

  removeManualApp: (appId: string) =>
    call<void>('remove_manual_app', { appId }, () => mockEngine.removeManualApp(appId)),

  updateAppProfile: (appId: string, favorite: boolean, profile: AppProfile) =>
    call<void>('update_app_profile', { appId, favorite, profile }, () =>
      mockEngine.updateAppProfile(appId, favorite, profile),
    ),

  launchApp: (entry: AppEntry) =>
    call<LaunchResult>('launch_app', { entry }, () => mockEngine.launchApp(entry)),

  // RAM
  getRamOverview: () =>
    call<RamOverview>('get_ram_overview', undefined, () => mockEngine.getRamOverview()),

  purgeRam: () =>
    call<RamPurgeResult>('purge_ram', undefined, () => mockEngine.purgeRam()),

  listStartupItems: () =>
    call<StartupItem[]>('list_startup_items', undefined, () => mockEngine.listStartupItems()),

  toggleStartupItem: (itemId: string, enabled: boolean) =>
    call<string>('toggle_startup_item', { itemId, enabled }, () =>
      mockEngine.toggleStartupItem(itemId, enabled),
    ),

  listServices: () =>
    call<ServiceItem[]>('list_services', undefined, () => mockEngine.listServices()),

  toggleService: (serviceName: string, pause: boolean) =>
    call<ServiceActionResult>('toggle_service', { serviceName, pause }, () =>
      mockEngine.toggleService(serviceName, pause),
    ),

  restoreAllServices: () =>
    call<number>('restore_all_services', undefined, () => mockEngine.restoreAllServices()),

  // Storage
  scanStorage: () =>
    call<StorageScanResult>('scan_storage', undefined, () => mockEngine.scanStorage()),

  updateQuickCleanPreset: (categoryIds: string[]) =>
    call<string[]>('update_quick_clean_preset', { categoryIds }, () =>
      mockEngine.updateQuickCleanPreset(categoryIds),
    ),

  cleanStorage: (categoryIds: string[], createRestorePoint: boolean) =>
    call<StorageCleanResult>('clean_storage', { categoryIds, createRestorePoint }, () =>
      mockEngine.cleanStorage(categoryIds, createRestorePoint),
    ),

  runQuickClean: () =>
    call<StorageCleanResult>('run_quick_clean', undefined, () => mockEngine.runQuickClean()),

  analyzeDisk: (rootPath: string) =>
    call<DiskAnalysisResult>('analyze_disk', { rootPath }, () => mockEngine.analyzeDisk(rootPath)),

  scanDuplicates: (folders: string[], minSizeKb: number) =>
    call<DuplicateScanResult>('scan_duplicates', { folders, minSizeKb }, () =>
      mockEngine.scanDuplicates(folders, minSizeKb),
    ),

  deleteDuplicates: (paths: string[], permanent: boolean) =>
    call<DuplicateDeleteResult>('delete_duplicates', { paths, permanent }, () =>
      mockEngine.deleteDuplicates(paths, permanent),
    ),

  // Power
  getPowerState: () =>
    call<PowerState>('get_power_state', undefined, () => mockEngine.getPowerState()),

  updatePowerConfig: (
    autoSwitchEnabled: boolean,
    acProfile: PowerProfileConfig,
    batteryProfile: PowerProfileConfig,
  ) =>
    call<PowerState>('update_power_config', { autoSwitchEnabled, acProfile, batteryProfile }, () =>
      mockEngine.updatePowerConfig(autoSwitchEnabled, acProfile, batteryProfile),
    ),

  activatePowerProfile: (profileId: string) =>
    call<PowerState>('activate_power_profile', { profileId }, () =>
      mockEngine.activatePowerProfile(profileId),
    ),

  clearPowerOverride: () =>
    call<PowerState>('clear_power_override', undefined, () => mockEngine.clearPowerOverride()),

  simulateChargerToggle: () => mockEngine.simulateChargerToggle(),

  // Safety & Snapshots
  getSafetyStatus: () =>
    call<SafetyStatus>('get_safety_status', undefined, () => mockEngine.getSafetyStatus()),

  installElevatedTask: () =>
    call<string>('install_elevated_task', undefined, () => mockEngine.installElevatedTask()),

  setStartupShell: (enabled: boolean) =>
    call<string>('set_startup_shell', { enabled }, () => mockEngine.setStartupShell(enabled)),

  createRestorePoint: (description?: string) =>
    call<string>('create_restore_point', { description: description ?? null }, () =>
      mockEngine.createRestorePoint(description),
    ),

  listSnapshots: () =>
    call<SnapshotEntry[]>('list_snapshots', undefined, () => mockEngine.listSnapshots()),

  createSnapshot: (label?: string) =>
    call<SnapshotEntry>('create_snapshot', { label: label ?? null }, () =>
      mockEngine.createSnapshot(label),
    ),

  restoreSnapshot: (snapshotId: string) =>
    call<string>('restore_snapshot', { snapshotId }, () => mockEngine.restoreSnapshot(snapshotId)),

  // Appearance & Wallpaper
  getAppearance: () =>
    call<AppearanceConfig>('get_appearance', undefined, () => mockEngine.getAppearance()),

  updateAppearance: (appearance: AppearanceConfig) =>
    call<AppearanceConfig>('update_appearance', { appearance }, () =>
      mockEngine.updateAppearance(appearance),
    ),

  getWindowsWallpaper: () =>
    call<WallpaperInfo>('get_windows_wallpaper', undefined, () =>
      mockEngine.getWindowsWallpaper(),
    ),

  loadCustomWallpaper: (path: string) =>
    call<WallpaperInfo>('load_custom_wallpaper', { path }, () =>
      mockEngine.loadCustomWallpaper(path),
    ),
};
