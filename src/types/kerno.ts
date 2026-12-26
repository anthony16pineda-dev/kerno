export interface SystemMetrics {
  ramTotalMb: number;
  ramUsedMb: number;
  ramAvailableMb: number;
  ramPercent: number;
  cpuPercent: number;
  diskTotalGb: number;
  diskFreeGb: number;
  diskUsedPercent: number;
  processCount: number;
  kernoRssMb: number;
  uptimeSeconds: number;
}

export interface BatteryInfo {
  hasBattery: boolean;
  isAcOnline: boolean;
  percent: number;
  isCharging: boolean;
  remainingMinutes: number | null;
}

export interface WifiInfo {
  connected: boolean;
  ssid: string | null;
  signalPercent: number;
}

export interface SystemControlsState {
  volumePercent: number;
  isMuted: boolean;
  brightnessPercent: number;
  brightnessSupported: boolean;
  battery: BatteryInfo;
  wifi: WifiInfo;
}

export interface RunningWindow {
  hwnd: number;
  pid: number;
  title: string;
  processName: string;
  memoryMb: number;
}

export interface ShellStatus {
  launcherModeActive: boolean;
  explorerRunning: boolean;
  explorerMode: 'oem_compatible' | 'kill_explorer' | string;
  uiUnloadEnabled: boolean;
  isElevated: boolean;
  startupShellEnabled: boolean;
  elevatedTaskInstalled: boolean;
  runningAppName: string | null;
  runningAppPid: number | null;
  platform: string;
}

export interface HardwareOsdEvent {
  kind: 'volume' | 'brightness';
  value: number;
  muted: boolean;
}

export type AppSource = 'startMenu' | 'steam' | 'epic' | 'xbox' | 'gog' | 'manual';

export type AppPowerOverride = 'auto' | 'turbo' | 'balanced' | 'eco';

export interface AppProfile {
  cleanRamBeforeLaunch: boolean;
  powerOverride: AppPowerOverride;
  unloadUiWhileRunning: boolean;
  pauseOptionalServices: boolean;
}

export interface AppEntry {
  id: string;
  name: string;
  executable: string;
  args: string | null;
  workingDir: string | null;
  source: AppSource;
  category: string;
  favorite: boolean;
  lastLaunched: string | null;
  launchCount: number;
  iconDataUrl?: string | null;
  profile: AppProfile;
}

export interface AddAppInput {
  name: string;
  executable: string;
  args?: string | null;
  category?: string | null;
  favorite?: boolean;
  profile?: AppProfile;
}

export interface LaunchResult {
  launched: boolean;
  appId: string;
  appName: string;
  pid: number | null;
  ramFreedMb: number;
  powerApplied: string | null;
  uiUnloaded: boolean;
  message: string;
}

export interface RamProcessInfo {
  pid: number;
  name: string;
  memoryMb: number;
}

export interface RamOverview {
  totalMb: number;
  usedMb: number;
  availableMb: number;
  standbyEstimateMb: number;
  percentUsed: number;
  topProcesses: RamProcessInfo[];
  pausedServicesCount: number;
  isElevated: boolean;
}

export interface RamPurgeResult {
  beforeUsedMb: number;
  afterUsedMb: number;
  freedMb: number;
  processesTrimmed: number;
  standbyPurged: boolean;
  elevatedUsed: boolean;
  message: string;
}

export interface StartupItem {
  id: string;
  name: string;
  command: string;
  location: string;
  enabled: boolean;
  impact: 'Alto' | 'Medio' | 'Bajo' | string;
}

export interface ServiceItem {
  name: string;
  displayName: string;
  description: string;
  category: string;
  status: string;
  safeToPause: boolean;
  pausedByKerno: boolean;
}

export interface ServiceActionResult {
  serviceName: string;
  newStatus: string;
  snapshotId: string | null;
  message: string;
}

export interface StorageCategory {
  id: string;
  name: string;
  description: string;
  group: 'cache' | 'system' | string;
  sizeBytes: number;
  fileCount: number;
  safeForQuickClean: boolean;
  quickCleanSelected: boolean;
  requiresAdmin: boolean;
  paths: string[];
}

export interface StorageScanResult {
  categories: StorageCategory[];
  totalReclaimableBytes: number;
  quickCleanBytes: number;
  scannedAt: string;
}

export interface StorageCleanItemResult {
  categoryId: string;
  name: string;
  freedBytes: number;
  filesRemoved: number;
  skippedLocked: number;
  status: string;
  note: string | null;
}

export interface StorageCleanResult {
  totalFreedBytes: number;
  totalFilesRemoved: number;
  items: StorageCleanItemResult[];
  restorePointCreated: boolean;
  durationMs: number;
}

export interface DiskNode {
  name: string;
  path: string;
  sizeBytes: number;
  fileCount: number;
  isDir: boolean;
  percentOfParent: number;
}

export interface LargeFileEntry {
  name: string;
  path: string;
  sizeBytes: number;
  extension: string;
}

export interface DiskAnalysisResult {
  rootPath: string;
  totalBytes: number;
  scannedFiles: number;
  children: DiskNode[];
  largestFiles: LargeFileEntry[];
  durationMs: number;
}

export interface DuplicateFile {
  path: string;
  name: string;
  folder: string;
  modified: string;
  keepRecommended: boolean;
}

export interface DuplicateGroup {
  hash: string;
  sizeBytes: number;
  wastedBytes: number;
  files: DuplicateFile[];
}

export interface DuplicateScanResult {
  scannedFolders: string[];
  groups: DuplicateGroup[];
  totalWastedBytes: number;
  totalDuplicateFiles: number;
  durationMs: number;
}

export interface DuplicateDeleteResult {
  deletedCount: number;
  freedBytes: number;
  sentToRecycleBin: boolean;
  failedPaths: string[];
}

export interface PowerProfileConfig {
  id: string;
  name: string;
  windowsPlanGuid: string;
  maxCpuPercent: number;
  turboBoostEnabled: boolean;
  trimRamOnSwitch: boolean;
  description: string;
}

export interface PowerState {
  battery: BatteryInfo;
  autoSwitchEnabled: boolean;
  activeProfileId: string;
  overrideActive: string | null;
  acProfile: PowerProfileConfig;
  batteryProfile: PowerProfileConfig;
  currentWindowsPlan: string;
  estimatedTempProfile: string;
}

export interface SnapshotEntry {
  id: string;
  createdAt: string;
  kind: string;
  label: string;
  itemsCount: number;
  payload: unknown;
}

export interface SafetyStatus {
  isElevated: boolean;
  elevatedTaskInstalled: boolean;
  startupShellTaskInstalled: boolean;
  snapshotsCount: number;
  lastRestorePoint: string | null;
  wakeHotkey: string;
  emergencyHotkey: string;
}

export interface AppearanceConfig {
  theme: 'dark' | 'light';
  wallpaperMode: 'windows' | 'preset' | 'custom';
  wallpaperPreset: 'bloom-dark' | 'bloom-light' | 'waves-dark' | 'waves-light';
  customWallpaperPath: string | null;
  wallpaperBlur: number;
  showDesktopWidgets: boolean;
  dockMagnification: boolean;
}

export interface WallpaperInfo {
  dataUrl: string | null;
  sourcePath: string | null;
}

export type SettingsSection = 'ram' | 'storage' | 'power' | 'appearance' | 'security';

export type ActiveTab = 'launcher' | 'ram' | 'storage' | 'power' | 'settings';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'info' | 'success' | 'warning' | 'danger';
}
