import { invoke } from '@tauri-apps/api/core';
import type {
  AddAppInput,
  AppEntry,
  AppProfile,
  AppearanceConfig,
  AudioOutputDevice,
  BluetoothState,
  ConnectivityState,
  DesktopItem,
  DesktopItemKind,
  DesktopItemProperties,
  DesktopState,
  DirectoryListing,
  DiskAnalysisResult,
  DuplicateDeleteResult,
  DuplicateScanResult,
  FileSidebarData,
  FileTransferProgress,
  LaunchResult,
  OpenDesktopResult,
  PasteResult,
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
  WifiNetwork,
  WifiState,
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

  getIconForPath: (path: string, isDir: boolean) =>
    call<string | null>('get_icon_for_path', { path, isDir }, async () => null),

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

  // Connectivity: Wi-Fi, Bluetooth & Audio Output
  getConnectivityState: () =>
    call<ConnectivityState>('get_connectivity_state', undefined, () =>
      mockEngine.getConnectivityState(),
    ),

  setWifiEnabled: (enabled: boolean) =>
    call<WifiState>('set_wifi_enabled', { enabled }, () => mockEngine.setWifiEnabled(enabled)),

  scanWifiNetworks: () =>
    call<WifiNetwork[]>('scan_wifi_networks', undefined, () => mockEngine.scanWifiNetworks()),

  connectWifiNetwork: (ssid: string, password?: string | null) =>
    call<WifiState>('connect_wifi_network', { ssid, password: password ?? null }, () =>
      mockEngine.connectWifiNetwork(ssid, password),
    ),

  disconnectWifi: () =>
    call<WifiState>('disconnect_wifi', undefined, () => mockEngine.disconnectWifi()),

  setBluetoothEnabled: (enabled: boolean) =>
    call<BluetoothState>('set_bluetooth_enabled', { enabled }, () =>
      mockEngine.setBluetoothEnabled(enabled),
    ),

  toggleBluetoothDevice: (address: string, connect: boolean) =>
    call<BluetoothState>('toggle_bluetooth_device', { address, connect }, () =>
      mockEngine.toggleBluetoothDevice(address, connect),
    ),

  listAudioOutputDevices: () =>
    call<AudioOutputDevice[]>('list_audio_output_devices', undefined, () =>
      mockEngine.listAudioOutputDevices(),
    ),

  setDefaultAudioOutput: (deviceId: string) =>
    call<AudioOutputDevice[]>('set_default_audio_output', { deviceId }, () =>
      mockEngine.setDefaultAudioOutput(deviceId),
    ),

  openWindowsSettingsUri: (uri: string) =>
    call<void>('open_windows_settings_uri', { uri }, () => mockEngine.openWindowsSettingsUri(uri)),

  // Interactive Desktop Items
  getDesktopState: () =>
    call<DesktopState>('get_desktop_state', undefined, () => mockEngine.getDesktopState()),

  addDesktopItem: (
    targetPath: string,
    opts?: { label?: string | null; kind?: DesktopItemKind | null; appId?: string | null },
  ) =>
    call<DesktopItem>(
      'add_desktop_item',
      {
        label: opts?.label ?? null,
        targetPath,
        kind: opts?.kind ?? null,
        appId: opts?.appId ?? null,
      },
      () => mockEngine.addDesktopItem(targetPath, opts),
    ),

  addDesktopPaths: (paths: string[]) =>
    call<DesktopState>('add_desktop_paths', { paths }, () => mockEngine.addDesktopPaths(paths)),

  removeDesktopItem: (id: string, targetPath?: string | null) =>
    call<DesktopState>('remove_desktop_item', { id, targetPath: targetPath ?? null }, () =>
      mockEngine.removeDesktopItem(id, targetPath),
    ),

  renameDesktopItem: (id: string, newLabel: string) =>
    call<DesktopState>('rename_desktop_item', { id, newLabel }, () =>
      mockEngine.renameDesktopItem(id, newLabel),
    ),

  reorderDesktopItems: (orderedIds: string[]) =>
    call<DesktopState>('reorder_desktop_items', { orderedIds }, () =>
      mockEngine.reorderDesktopItems(orderedIds),
    ),

  setDesktopSettings: (syncWindowsDesktop: boolean, singleClickOpen: boolean) =>
    call<DesktopState>('set_desktop_settings', { syncWindowsDesktop, singleClickOpen }, () =>
      mockEngine.setDesktopSettings(syncWindowsDesktop, singleClickOpen),
    ),

  openDesktopItem: (item: DesktopItem) =>
    call<OpenDesktopResult>('open_desktop_item', { item }, () => mockEngine.openDesktopItem(item)),

  getDesktopItemProperties: (
    path: string,
    label: string,
    kind: DesktopItemKind,
    isSyncedFromWindows: boolean,
  ) =>
    call<DesktopItemProperties>(
      'get_desktop_item_properties',
      { path, label, kind, isSyncedFromWindows },
      () => mockEngine.getDesktopItemProperties(path, label, kind, isSyncedFromWindows),
    ),

  // Multi-Window Integrated File Explorer
  openFileExplorer: (initialPath?: string | null) =>
    call<string>('open_file_explorer', { initialPath: initialPath ?? null }, async () => 'sim-files'),

  getFileSidebar: () =>
    call<FileSidebarData>('get_file_sidebar', undefined, () => mockEngine.getFileSidebar()),

  ejectRemovableDrive: (mountPoint: string) =>
    call<string>('eject_removable_drive', { mountPoint }, () =>
      mockEngine.ejectRemovableDrive(mountPoint),
    ),

  listDirectory: (path: string, showHidden = false) =>
    call<DirectoryListing>('list_directory', { path, showHidden }, () =>
      mockEngine.listDirectory(path, showHidden),
    ),

  createFolder: (parent: string, name: string) =>
    call<string>('create_folder', { parent, name }, () => mockEngine.createFolder(parent, name)),

  createFile: (parent: string, name: string) =>
    call<string>('create_file', { parent, name }, () => mockEngine.createFile(parent, name)),

  renamePath: (path: string, newName: string) =>
    call<string>('rename_path', { path, newName }, () => mockEngine.renamePath(path, newName)),

  checkPasteConflicts: (sources: string[], destDir: string) =>
    call<string[]>('check_paste_conflicts', { sources, destDir }, () =>
      mockEngine.checkPasteConflicts(sources, destDir),
    ),

  pasteFiles: (
    sources: string[],
    destDir: string,
    cut: boolean,
    conflictPolicy: 'rename' | 'overwrite' | 'skip',
    onSimProgress?: (p: FileTransferProgress) => void,
  ) =>
    call<PasteResult>('paste_files', { sources, destDir, cut, conflictPolicy }, () =>
      mockEngine.pasteFiles(sources, destDir, cut, conflictPolicy, onSimProgress),
    ),

  deletePathsToTrash: (paths: string[], permanent = false) =>
    call<number>('delete_paths_to_trash', { paths, permanent }, () =>
      mockEngine.deletePathsToTrash(paths, permanent),
    ),

  emptyRecycleBin: () =>
    call<void>('empty_recycle_bin', undefined, () => mockEngine.emptyRecycleBin()),

  openPathDefault: (path: string) =>
    call<void>('open_path_default', { path }, () => mockEngine.openPathDefault(path)),

  openTerminalAt: (path: string) =>
    call<void>('open_terminal_at', { path }, () => mockEngine.openTerminalAt(path)),
};
