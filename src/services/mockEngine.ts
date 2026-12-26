import type {
  AddAppInput,
  AppEntry,
  AppProfile,
  AppearanceConfig,
  DiskAnalysisResult,
  DuplicateDeleteResult,
  DuplicateGroup,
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
  StorageCategory,
  StorageCleanResult,
  StorageScanResult,
  SystemControlsState,
  SystemMetrics,
  WallpaperInfo,
} from '../types/kerno';

const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class MockKernoEngine {
  private launcherModeActive = false;
  private explorerRunning = true;
  private uiUnloadEnabled = true;
  private startupShellEnabled = false;
  private elevatedTaskInstalled = true;
  private isElevated = true;
  private volumePercent = 64;
  private isMuted = false;
  private brightnessPercent = 78;
  private isAcOnline = true;
  private batteryPercent = 86;
  private ramTotalMb = 16384;
  private ramUsedMb = 9840;
  private standbyMb = 3620;
  private diskTotalGb = 476.9;
  private diskFreeGb = 84.2;
  private runningAppName: string | null = null;
  private runningAppPid: number | null = null;
  private lastRestorePoint: string | null = null;

  private runningWindows: RunningWindow[] = [
    { hwnd: 1001, pid: 8420, title: 'Visual Studio Code — kerno', processName: 'Code.exe', memoryMb: 842 },
    { hwnd: 1002, pid: 11240, title: 'Microsoft Edge — Documentación Rust', processName: 'msedge.exe', memoryMb: 615 },
    { hwnd: 1003, pid: 9512, title: 'Windows Terminal', processName: 'WindowsTerminal.exe', memoryMb: 94 },
  ];

  private apps: AppEntry[] = [
    {
      id: 'steam_1091500',
      name: 'Cyberpunk 2077',
      executable: 'steam://rungameid/1091500',
      args: null,
      workingDir: null,
      source: 'steam',
      category: 'Juegos',
      favorite: true,
      lastLaunched: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
      launchCount: 14,
      profile: {
        cleanRamBeforeLaunch: true,
        powerOverride: 'turbo',
        unloadUiWhileRunning: true,
        pauseOptionalServices: true,
      },
    },
    {
      id: 'steam_1245620',
      name: 'Elden Ring',
      executable: 'steam://rungameid/1245620',
      args: null,
      workingDir: null,
      source: 'steam',
      category: 'Juegos',
      favorite: true,
      lastLaunched: new Date(Date.now() - 1000 * 60 * 60 * 28).toISOString(),
      launchCount: 9,
      profile: {
        cleanRamBeforeLaunch: true,
        powerOverride: 'turbo',
        unloadUiWhileRunning: true,
        pauseOptionalServices: true,
      },
    },
    {
      id: 'epic_fortnite',
      name: 'Fortnite',
      executable: 'com.epicgames.launcher://apps/Fortnite?action=launch&silent=true',
      args: null,
      workingDir: 'C:\\Program Files\\Epic Games\\Fortnite',
      source: 'epic',
      category: 'Juegos',
      favorite: false,
      lastLaunched: new Date(Date.now() - 1000 * 60 * 60 * 72).toISOString(),
      launchCount: 5,
      profile: {
        cleanRamBeforeLaunch: true,
        powerOverride: 'turbo',
        unloadUiWhileRunning: true,
        pauseOptionalServices: true,
      },
    },
    {
      id: 'start_vscode',
      name: 'Visual Studio Code',
      executable: 'C:\\Users\\Usuario\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe',
      args: null,
      workingDir: null,
      source: 'startMenu',
      category: 'Desarrollo',
      favorite: true,
      lastLaunched: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
      launchCount: 42,
      profile: {
        cleanRamBeforeLaunch: true,
        powerOverride: 'auto',
        unloadUiWhileRunning: true,
        pauseOptionalServices: false,
      },
    },
    {
      id: 'start_davinci',
      name: 'DaVinci Resolve',
      executable: 'C:\\Program Files\\Blackmagic Design\\DaVinci Resolve\\Resolve.exe',
      args: null,
      workingDir: null,
      source: 'startMenu',
      category: 'Creatividad y Media',
      favorite: true,
      lastLaunched: new Date(Date.now() - 1000 * 60 * 60 * 14).toISOString(),
      launchCount: 11,
      profile: {
        cleanRamBeforeLaunch: true,
        powerOverride: 'turbo',
        unloadUiWhileRunning: true,
        pauseOptionalServices: true,
      },
    },
    {
      id: 'start_blender',
      name: 'Blender 4.3',
      executable: 'C:\\Program Files\\Blender Foundation\\Blender 4.3\\blender.exe',
      args: null,
      workingDir: null,
      source: 'startMenu',
      category: 'Creatividad y Media',
      favorite: false,
      lastLaunched: null,
      launchCount: 3,
      profile: {
        cleanRamBeforeLaunch: true,
        powerOverride: 'turbo',
        unloadUiWhileRunning: true,
        pauseOptionalServices: false,
      },
    },
    {
      id: 'xbox_forza',
      name: 'Forza Horizon 5',
      executable: 'shell:AppsFolder\\Microsoft.624F8B84B80_8wekyb3d8bbwe!Forzahorizon5',
      args: null,
      workingDir: null,
      source: 'xbox',
      category: 'Juegos',
      favorite: false,
      lastLaunched: null,
      launchCount: 2,
      profile: {
        cleanRamBeforeLaunch: true,
        powerOverride: 'turbo',
        unloadUiWhileRunning: true,
        pauseOptionalServices: true,
      },
    },
    {
      id: 'gog_witcher3',
      name: 'The Witcher 3: Wild Hunt',
      executable: 'C:\\GOG Games\\The Witcher 3\\bin\\x64\\witcher3.exe',
      args: null,
      workingDir: 'C:\\GOG Games\\The Witcher 3\\bin\\x64',
      source: 'gog',
      category: 'Juegos',
      favorite: false,
      lastLaunched: null,
      launchCount: 4,
      profile: {
        cleanRamBeforeLaunch: true,
        powerOverride: 'turbo',
        unloadUiWhileRunning: true,
        pauseOptionalServices: true,
      },
    },
    {
      id: 'start_edge',
      name: 'Microsoft Edge',
      executable: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      args: null,
      workingDir: null,
      source: 'startMenu',
      category: 'Navegación y Chat',
      favorite: false,
      lastLaunched: new Date(Date.now() - 1000 * 60 * 50).toISOString(),
      launchCount: 27,
      profile: {
        cleanRamBeforeLaunch: false,
        powerOverride: 'eco',
        unloadUiWhileRunning: false,
        pauseOptionalServices: false,
      },
    },
    {
      id: 'start_discord',
      name: 'Discord',
      executable: 'C:\\Users\\Usuario\\AppData\\Local\\Discord\\Update.exe',
      args: '--processStart Discord.exe',
      workingDir: null,
      source: 'startMenu',
      category: 'Navegación y Chat',
      favorite: false,
      lastLaunched: null,
      launchCount: 8,
      profile: {
        cleanRamBeforeLaunch: false,
        powerOverride: 'auto',
        unloadUiWhileRunning: false,
        pauseOptionalServices: false,
      },
    },
    {
      id: 'start_obs',
      name: 'OBS Studio',
      executable: 'C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe',
      args: null,
      workingDir: null,
      source: 'startMenu',
      category: 'Creatividad y Media',
      favorite: false,
      lastLaunched: null,
      launchCount: 6,
      profile: {
        cleanRamBeforeLaunch: true,
        powerOverride: 'balanced',
        unloadUiWhileRunning: true,
        pauseOptionalServices: false,
      },
    },
    {
      id: 'start_terminal',
      name: 'Windows Terminal',
      executable: 'C:\\Users\\Usuario\\AppData\\Local\\Microsoft\\WindowsApps\\wt.exe',
      args: null,
      workingDir: null,
      source: 'startMenu',
      category: 'Desarrollo',
      favorite: false,
      lastLaunched: null,
      launchCount: 19,
      profile: {
        cleanRamBeforeLaunch: false,
        powerOverride: 'auto',
        unloadUiWhileRunning: false,
        pauseOptionalServices: false,
      },
    },
  ];

  private startupItems: StartupItem[] = [
    { id: 'HKCU::Discord', name: 'Discord', command: 'C:\\Users\\Usuario\\AppData\\Local\\Discord\\Update.exe --processStart Discord.exe', location: 'HKCU', enabled: true, impact: 'Alto' },
    { id: 'HKCU::Steam', name: 'Steam Client Bootstrapper', command: '"C:\\Program Files (x86)\\Steam\\steam.exe" -silent', location: 'HKCU', enabled: true, impact: 'Alto' },
    { id: 'HKCU::OneDrive', name: 'Microsoft OneDrive', command: '"C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe" /background', location: 'HKCU', enabled: true, impact: 'Alto' },
    { id: 'HKCU::Spotify', name: 'Spotify Web Helper', command: '"C:\\Users\\Usuario\\AppData\\Roaming\\Spotify\\Spotify.exe" --autostart', location: 'HKCU', enabled: false, impact: 'Alto' },
    { id: 'HKLM::EdgeAutoLaunch', name: 'Microsoft Edge Auto-Launch', command: '"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe" --no-startup-window', location: 'HKLM', enabled: true, impact: 'Medio' },
    { id: 'HKLM::RealtekHD', name: 'Realtek HD Audio Universal', command: 'C:\\Windows\\System32\\RtkAudUService64.exe', location: 'HKLM', enabled: true, impact: 'Bajo' },
  ];

  private services: ServiceItem[] = [
    { name: 'SysMain', displayName: 'SysMain (Superfetch)', description: 'Precarga apps en RAM. Pausarlo libera memoria en caché y reduce uso de disco en juegos/apps pesadas.', category: 'Rendimiento', status: 'En ejecución', safeToPause: true, pausedByKerno: false },
    { name: 'Spooler', displayName: 'Cola de impresión', description: 'Solo necesario al imprimir documentos o guardar con impresoras virtuales.', category: 'Periféricos', status: 'En ejecución', safeToPause: true, pausedByKerno: false },
    { name: 'WSearch', displayName: 'Windows Search (Indexación)', description: 'Indexa archivos en segundo plano. Pausarlo reduce lecturas de SSD y uso de RAM/CPU.', category: 'Almacenamiento', status: 'En ejecución', safeToPause: true, pausedByKerno: false },
    { name: 'XblAuthManager', displayName: 'Administrador de autenticación Xbox Live', description: 'Autenticación para juegos de Xbox/Microsoft Store.', category: 'Xbox', status: 'En ejecución', safeToPause: true, pausedByKerno: false },
    { name: 'XblGameSave', displayName: 'Partidas guardadas de Xbox Live', description: 'Sincronización en la nube de partidas de Xbox.', category: 'Xbox', status: 'Detenido', safeToPause: true, pausedByKerno: false },
    { name: 'DiagTrack', displayName: 'Experiencias del usuario y telemetría', description: 'Recopilación de diagnóstico y telemetría de Windows en segundo plano.', category: 'Telemetría', status: 'En ejecución', safeToPause: true, pausedByKerno: false },
    { name: 'WerSvc', displayName: 'Informe de errores de Windows', description: 'Envía volcados e informes cuando una app falla.', category: 'Telemetría', status: 'En ejecución', safeToPause: true, pausedByKerno: false },
    { name: 'edgeupdate', displayName: 'Actualizador de Microsoft Edge', description: 'Comprueba actualizaciones de Edge en segundo plano.', category: 'Actualizadores', status: 'En ejecución', safeToPause: true, pausedByKerno: false },
  ];

  private storageCategories: StorageCategory[] = [
    {
      id: 'user_temp',
      name: 'Temporales del usuario',
      description: 'Archivos temporales creados por aplicaciones en %TEMP%.',
      group: 'cache',
      sizeBytes: Math.round(1.42 * GB),
      fileCount: 1842,
      safeForQuickClean: true,
      quickCleanSelected: true,
      requiresAdmin: false,
      paths: ['C:\\Users\\Usuario\\AppData\\Local\\Temp'],
    },
    {
      id: 'windows_temp',
      name: 'Temporales de Windows',
      description: 'Archivos temporales del sistema en C:\\Windows\\Temp.',
      group: 'cache',
      sizeBytes: Math.round(486 * MB),
      fileCount: 312,
      safeForQuickClean: true,
      quickCleanSelected: true,
      requiresAdmin: true,
      paths: ['C:\\Windows\\Temp'],
    },
    {
      id: 'browsers_cache',
      name: 'Caché de navegadores',
      description: 'Solo caché multimedia y código (Edge, Chrome, Brave, Firefox). Nunca toca sesiones, cookies ni contraseñas.',
      group: 'cache',
      sizeBytes: Math.round(2.34 * GB),
      fileCount: 9410,
      safeForQuickClean: true,
      quickCleanSelected: true,
      requiresAdmin: false,
      paths: ['Edge\\Cache_Data', 'Chrome\\Cache_Data', 'Firefox\\cache2'],
    },
    {
      id: 'shader_cache',
      name: 'Caché de Shaders GPU / DirectX',
      description: 'Cachés compilados de DirectX, NVIDIA, AMD e Intel (se regeneran solos al abrir juegos).',
      group: 'cache',
      sizeBytes: Math.round(1.88 * GB),
      fileCount: 528,
      safeForQuickClean: true,
      quickCleanSelected: true,
      requiresAdmin: false,
      paths: ['LocalAppData\\D3DSCache', 'LocalAppData\\NVIDIA\\DXCache'],
    },
    {
      id: 'apps_dev_cache',
      name: 'Caché de Discord, Steam y Dev',
      description: 'Cachés web de Discord y Steam, además de cachés de paquetes npm y pip.',
      group: 'cache',
      sizeBytes: Math.round(3.15 * GB),
      fileCount: 14230,
      safeForQuickClean: true,
      quickCleanSelected: true,
      requiresAdmin: false,
      paths: ['Discord\\Cache', 'Steam\\htmlcache', 'npm-cache', 'pip\\Cache'],
    },
    {
      id: 'crash_dumps',
      name: 'Volcados e informes de errores',
      description: 'Archivos CrashDumps, Minidumps e informes WER.',
      group: 'cache',
      sizeBytes: Math.round(640 * MB),
      fileCount: 28,
      safeForQuickClean: true,
      quickCleanSelected: true,
      requiresAdmin: false,
      paths: ['LocalAppData\\CrashDumps', 'C:\\Windows\\Minidump'],
    },
    {
      id: 'recycle_bin',
      name: 'Papelera de reciclaje',
      description: 'Vacía de forma segura los archivos acumulados en la Papelera.',
      group: 'cache',
      sizeBytes: Math.round(1.96 * GB),
      fileCount: 47,
      safeForQuickClean: true,
      quickCleanSelected: true,
      requiresAdmin: false,
      paths: ['Papelera de Windows'],
    },
    {
      id: 'windows_update',
      name: 'Caché de Windows Update',
      description: 'Descargas viejas de actualizaciones en SoftwareDistribution\\Download.',
      group: 'system',
      sizeBytes: Math.round(3.72 * GB),
      fileCount: 615,
      safeForQuickClean: false,
      quickCleanSelected: false,
      requiresAdmin: true,
      paths: ['C:\\Windows\\SoftwareDistribution\\Download'],
    },
    {
      id: 'delivery_optimization',
      name: 'Optimización de entrega',
      description: 'Caché P2P de actualizaciones de Windows y Microsoft Store.',
      group: 'system',
      sizeBytes: Math.round(1.24 * GB),
      fileCount: 84,
      safeForQuickClean: false,
      quickCleanSelected: false,
      requiresAdmin: true,
      paths: ['C:\\Windows\\ServiceProfiles\\NetworkService\\...\\DeliveryOptimization\\Cache'],
    },
    {
      id: 'winsxs_dism',
      name: 'Almacén de componentes (WinSxS / DISM)',
      description: 'Limpia versiones obsoletas de componentes de Windows mediante DISM seguro.',
      group: 'system',
      sizeBytes: Math.round(4.1 * GB),
      fileCount: 1200,
      safeForQuickClean: false,
      quickCleanSelected: false,
      requiresAdmin: true,
      paths: ['C:\\Windows\\WinSxS (vía DISM)'],
    },
    {
      id: 'windows_old',
      name: 'Instalación previa (Windows.old)',
      description: 'Respaldo de versiones anteriores de Windows si existe en C:\\Windows.old.',
      group: 'system',
      sizeBytes: 0,
      fileCount: 0,
      safeForQuickClean: false,
      quickCleanSelected: false,
      requiresAdmin: true,
      paths: [],
    },
  ];

  private duplicateGroups: DuplicateGroup[] = [
    {
      hash: 'e3b0c44298fc1c149afbf4c8996fb924',
      sizeBytes: Math.round(842 * MB),
      wastedBytes: Math.round(842 * MB),
      files: [
        {
          path: 'C:\\Users\\Usuario\\Downloads\\Win11_24H2_Drivers_Pack.zip',
          name: 'Win11_24H2_Drivers_Pack.zip',
          folder: 'C:\\Users\\Usuario\\Downloads',
          modified: new Date(Date.now() - 86400_000 * 18).toISOString(),
          keepRecommended: true,
        },
        {
          path: 'C:\\Users\\Usuario\\Downloads\\Win11_24H2_Drivers_Pack (1).zip',
          name: 'Win11_24H2_Drivers_Pack (1).zip',
          folder: 'C:\\Users\\Usuario\\Downloads',
          modified: new Date(Date.now() - 86400_000 * 4).toISOString(),
          keepRecommended: false,
        },
      ],
    },
    {
      hash: '9f86d081884c7d659a2feaa0c55ad015',
      sizeBytes: Math.round(418 * MB),
      wastedBytes: Math.round(836 * MB),
      files: [
        {
          path: 'C:\\Users\\Usuario\\Videos\\Gameplay_Clip_04.mp4',
          name: 'Gameplay_Clip_04.mp4',
          folder: 'C:\\Users\\Usuario\\Videos',
          modified: new Date(Date.now() - 86400_000 * 30).toISOString(),
          keepRecommended: true,
        },
        {
          path: 'C:\\Users\\Usuario\\Videos\\Edits\\Gameplay_Clip_04_copia.mp4',
          name: 'Gameplay_Clip_04_copia.mp4',
          folder: 'C:\\Users\\Usuario\\Videos\\Edits',
          modified: new Date(Date.now() - 86400_000 * 12).toISOString(),
          keepRecommended: false,
        },
        {
          path: 'C:\\Users\\Usuario\\Downloads\\Gameplay_Clip_04.mp4',
          name: 'Gameplay_Clip_04.mp4',
          folder: 'C:\\Users\\Usuario\\Downloads',
          modified: new Date(Date.now() - 86400_000 * 2).toISOString(),
          keepRecommended: false,
        },
      ],
    },
    {
      hash: '4b227777d4dd1fc61c6f884f48641d02',
      sizeBytes: Math.round(196 * MB),
      wastedBytes: Math.round(196 * MB),
      files: [
        {
          path: 'C:\\Users\\Usuario\\Documents\\Proyectos\\Presentacion_Final.pptx',
          name: 'Presentacion_Final.pptx',
          folder: 'C:\\Users\\Usuario\\Documents\\Proyectos',
          modified: new Date(Date.now() - 86400_000 * 9).toISOString(),
          keepRecommended: true,
        },
        {
          path: 'C:\\Users\\Usuario\\Downloads\\Presentacion_Final (copia).pptx',
          name: 'Presentacion_Final (copia).pptx',
          folder: 'C:\\Users\\Usuario\\Downloads',
          modified: new Date(Date.now() - 86400_000 * 1).toISOString(),
          keepRecommended: false,
        },
      ],
    },
  ];

  private autoSwitchPower = true;
  private overridePower: string | null = null;
  private acProfile: PowerProfileConfig = {
    id: 'ac_turbo',
    name: 'Máximo Rendimiento (Enchufada)',
    windowsPlanGuid: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c',
    maxCpuPercent: 100,
    turboBoostEnabled: true,
    trimRamOnSwitch: false,
    description: 'CPU al 100%, Turbo Boost activo y plan de alto rendimiento para juegos y apps pesadas.',
  };
  private batteryProfile: PowerProfileConfig = {
    id: 'battery_eco',
    name: 'Ahorro y Baja Temperatura (Batería)',
    windowsPlanGuid: 'a1841308-3541-4fab-bc81-f71556f20b4a',
    maxCpuPercent: 72,
    turboBoostEnabled: false,
    trimRamOnSwitch: true,
    description: 'Limita CPU máxima y desactiva Turbo Boost para reducir calor, ruido de ventiladores y alargar la batería.',
  };
  private activeProfileId = 'ac_turbo';

  private snapshots: SnapshotEntry[] = [
    {
      id: 'snap_initial_01',
      createdAt: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
      kind: 'full',
      label: 'Estado inicial antes de primera optimización',
      itemsCount: 16,
      payload: {},
    },
  ];

  async getSystemMetrics(): Promise<SystemMetrics> {
    const jitter = Math.round((Math.random() - 0.5) * 90);
    const used = Math.max(2200, Math.min(this.ramTotalMb - 1200, this.ramUsedMb + jitter));
    const available = this.ramTotalMb - used;
    const cpuBase = this.activeProfileId === 'battery_eco' ? 11 : 19;
    return {
      ramTotalMb: this.ramTotalMb,
      ramUsedMb: used,
      ramAvailableMb: available,
      ramPercent: Number(((used / this.ramTotalMb) * 100).toFixed(1)),
      cpuPercent: Number((cpuBase + Math.random() * 7).toFixed(1)),
      diskTotalGb: this.diskTotalGb,
      diskFreeGb: Number(this.diskFreeGb.toFixed(1)),
      diskUsedPercent: Number((((this.diskTotalGb - this.diskFreeGb) / this.diskTotalGb) * 100).toFixed(1)),
      processCount: this.explorerRunning ? 148 : 112,
      kernoRssMb: this.launcherModeActive ? 6.4 : 28.2,
      uptimeSeconds: 14280,
    };
  }

  async getSystemControls(): Promise<SystemControlsState> {
    return {
      volumePercent: this.volumePercent,
      isMuted: this.isMuted,
      brightnessPercent: this.brightnessPercent,
      brightnessSupported: true,
      battery: {
        hasBattery: true,
        isAcOnline: this.isAcOnline,
        percent: this.batteryPercent,
        isCharging: this.isAcOnline && this.batteryPercent < 100,
        remainingMinutes: this.isAcOnline ? null : 318,
      },
      wifi: {
        connected: true,
        ssid: 'Fibra_5GHz',
        signalPercent: 92,
      },
    };
  }

  async setVolume(percent: number): Promise<number> {
    this.volumePercent = Math.max(0, Math.min(100, Math.round(percent)));
    if (this.volumePercent > 0) this.isMuted = false;
    return this.volumePercent;
  }

  async setMute(muted: boolean): Promise<boolean> {
    this.isMuted = muted;
    return this.isMuted;
  }

  async setBrightness(percent: number): Promise<number> {
    this.brightnessPercent = Math.max(5, Math.min(100, Math.round(percent)));
    return this.brightnessPercent;
  }

  private explorerMode: 'oem_compatible' | 'kill_explorer' = 'oem_compatible';

  async getShellStatus(): Promise<ShellStatus> {
    return {
      launcherModeActive: this.launcherModeActive,
      explorerRunning: this.explorerRunning,
      explorerMode: this.explorerMode,
      uiUnloadEnabled: this.uiUnloadEnabled,
      isElevated: this.isElevated,
      startupShellEnabled: this.startupShellEnabled,
      elevatedTaskInstalled: this.elevatedTaskInstalled,
      runningAppName: this.runningAppName,
      runningAppPid: this.runningAppPid,
      platform: 'windows-simulation',
    };
  }

  async setExplorerMode(mode: 'oem_compatible' | 'kill_explorer'): Promise<ShellStatus> {
    this.explorerMode = mode;
    return this.getShellStatus();
  }

  async enterLauncherMode(): Promise<ShellStatus> {
    await delay(260);
    this.launcherModeActive = true;
    this.explorerRunning = this.explorerMode === 'oem_compatible';
    this.ramUsedMb = Math.max(2400, this.ramUsedMb - (this.explorerMode === 'kill_explorer' ? 420 : 210));
    return this.getShellStatus();
  }

  async exitLauncherMode(): Promise<ShellStatus> {
    await delay(220);
    this.launcherModeActive = false;
    this.explorerRunning = true;
    this.ramUsedMb = Math.min(this.ramTotalMb - 2000, this.ramUsedMb + 380);
    return this.getShellStatus();
  }

  async setUiUnloadEnabled(enabled: boolean): Promise<boolean> {
    this.uiUnloadEnabled = enabled;
    return enabled;
  }

  async listRunningWindows(): Promise<RunningWindow[]> {
    return [...this.runningWindows];
  }

  async focusWindow(_hwnd: number): Promise<void> {
    await delay(80);
  }

  async closeWindow(hwnd: number): Promise<void> {
    const win = this.runningWindows.find((w) => w.hwnd === hwnd);
    this.runningWindows = this.runningWindows.filter((w) => w.hwnd !== hwnd);
    if (win) {
      this.ramUsedMb = Math.max(2200, this.ramUsedMb - Math.round(win.memoryMb * 0.75));
    }
  }

  async executePowerAction(action: string): Promise<string> {
    if (action === 'exit_to_explorer') {
      await this.exitLauncherMode();
      return 'Escritorio de Windows (explorer.exe) restaurado correctamente.';
    }
    const labels: Record<string, string> = {
      suspend: 'Simulación: equipo puesto en suspensión.',
      restart: 'Simulación: orden segura de reinicio enviada (servicios restaurados).',
      shutdown: 'Simulación: orden segura de apagado enviada (servicios restaurados).',
    };
    return labels[action] ?? 'Acción completada.';
  }

  async scanApps(): Promise<AppEntry[]> {
    await delay(140);
    return [...this.apps].sort(
      (a, b) => Number(b.favorite) - Number(a.favorite) || b.launchCount - a.launchCount || a.name.localeCompare(b.name),
    );
  }

  async addManualApp(input: AddAppInput): Promise<AppEntry> {
    const entry: AppEntry = {
      id: `manual_${Date.now()}`,
      name: input.name.trim(),
      executable: input.executable.trim(),
      args: input.args ?? null,
      workingDir: null,
      source: 'manual',
      category: input.category?.trim() || 'Aplicaciones',
      favorite: input.favorite ?? true,
      lastLaunched: null,
      launchCount: 0,
      profile: input.profile ?? {
        cleanRamBeforeLaunch: true,
        powerOverride: 'auto',
        unloadUiWhileRunning: true,
        pauseOptionalServices: false,
      },
    };
    this.apps.unshift(entry);
    return entry;
  }

  async removeManualApp(appId: string): Promise<void> {
    this.apps = this.apps.filter((a) => a.id !== appId);
  }

  async updateAppProfile(appId: string, favorite: boolean, profile: AppProfile): Promise<void> {
    const target = this.apps.find((a) => a.id === appId);
    if (target) {
      target.favorite = favorite;
      target.profile = { ...profile };
    }
  }

  async launchApp(entry: AppEntry): Promise<LaunchResult> {
    await delay(280);
    let ramFreedMb = 0;
    if (entry.profile.cleanRamBeforeLaunch) {
      const res = await this.purgeRam();
      ramFreedMb = res.freedMb;
    }

    let powerApplied: string | null = null;
    if (entry.profile.powerOverride !== 'auto') {
      const map: Record<string, string> = {
        turbo: 'Turbo (Sobrescritura de app)',
        balanced: 'Equilibrado (Sobrescritura de app)',
        eco: 'Ahorro Eco (Sobrescritura de app)',
      };
      powerApplied = map[entry.profile.powerOverride] ?? null;
      this.overridePower = powerApplied;
    }

    const found = this.apps.find((a) => a.id === entry.id);
    if (found) {
      found.launchCount += 1;
      found.lastLaunched = new Date().toISOString();
    }

    const fakePid = Math.floor(12000 + Math.random() * 25000);
    this.runningAppName = entry.name;
    this.runningAppPid = fakePid;

    if (!this.runningWindows.some((w) => w.title.includes(entry.name))) {
      this.runningWindows.unshift({
        hwnd: Math.floor(2000 + Math.random() * 8000),
        pid: fakePid,
        title: entry.name,
        processName: `${entry.name.replace(/\s+/g, '')}.exe`,
        memoryMb: entry.category === 'Juegos' ? 2480 : 420,
      });
    }

    const uiUnloaded = this.launcherModeActive && entry.profile.unloadUiWhileRunning && this.uiUnloadEnabled;

    return {
      launched: true,
      appId: entry.id,
      appName: entry.name,
      pid: fakePid,
      ramFreedMb,
      powerApplied,
      uiUnloaded,
      message: uiUnloaded
        ? `${entry.name} iniciado. En Windows 11 la ventana WebView2 se descargaría ahora dejando ~5 MB en Rust (Ctrl+Shift+Space para despertar).`
        : `${entry.name} iniciado con su perfil de optimización.`,
    };
  }

  async getRamOverview(): Promise<RamOverview> {
    const avail = this.ramTotalMb - this.ramUsedMb;
    return {
      totalMb: this.ramTotalMb,
      usedMb: this.ramUsedMb,
      availableMb: avail,
      standbyEstimateMb: this.standbyMb,
      percentUsed: Number(((this.ramUsedMb / this.ramTotalMb) * 100).toFixed(1)),
      topProcesses: [
        { pid: 11240, name: 'msedge.exe', memoryMb: Math.round(this.ramUsedMb * 0.14) },
        { pid: 8420, name: 'Code.exe', memoryMb: Math.round(this.ramUsedMb * 0.11) },
        { pid: 5120, name: 'Discord.exe', memoryMb: Math.round(this.ramUsedMb * 0.07) },
        { pid: 3104, name: 'svchost.exe (SysMain)', memoryMb: Math.round(this.ramUsedMb * 0.05) },
        { pid: 6720, name: 'steamwebhelper.exe', memoryMb: Math.round(this.ramUsedMb * 0.05) },
        { pid: 2210, name: 'SearchIndexer.exe', memoryMb: Math.round(this.ramUsedMb * 0.03) },
        { pid: 9512, name: 'WindowsTerminal.exe', memoryMb: 94 },
        { pid: 1408, name: 'kerno.exe', memoryMb: this.launcherModeActive ? 6 : 28 },
      ],
      pausedServicesCount: this.services.filter((s) => s.pausedByKerno).length,
      isElevated: this.isElevated,
    };
  }

  async purgeRam(): Promise<RamPurgeResult> {
    await delay(420);
    const before = this.ramUsedMb;
    const drop = before > 4600 ? Math.round((before - 3600) * 0.58) : Math.round(before * 0.08);
    this.ramUsedMb = Math.max(2680, before - drop);
    const standbyFreed = Math.round(this.standbyMb * 0.85);
    this.standbyMb = Math.max(240, this.standbyMb - standbyFreed);
    const freed = before - this.ramUsedMb;
    return {
      beforeUsedMb: before,
      afterUsedMb: this.ramUsedMb,
      freedMb: freed,
      processesTrimmed: 74,
      standbyPurged: true,
      elevatedUsed: true,
      message: `RAM optimizada: ${freed} MB liberados en Working Sets y ${standbyFreed} MB purgados de la Standby List.`,
    };
  }

  async listStartupItems(): Promise<StartupItem[]> {
    return [...this.startupItems];
  }

  async toggleStartupItem(itemId: string, enabled: boolean): Promise<string> {
    const item = this.startupItems.find((i) => i.id === itemId);
    if (!item) throw new Error('Elemento no encontrado');
    item.enabled = enabled;
    this.snapshots.unshift({
      id: `snap_${Date.now()}`,
      createdAt: new Date().toISOString(),
      kind: 'startup',
      label: `Inicio de Windows: ${item.name}`,
      itemsCount: 1,
      payload: { itemId, enabled: !enabled },
    });
    return enabled
      ? `${item.name} activado en el inicio de Windows.`
      : `${item.name} desactivado del inicio de Windows (reversible).`;
  }

  async listServices(): Promise<ServiceItem[]> {
    return [...this.services];
  }

  async toggleService(serviceName: string, pause: boolean): Promise<ServiceActionResult> {
    await delay(180);
    const svc = this.services.find((s) => s.name === serviceName);
    if (!svc) throw new Error('Servicio no encontrado');
    svc.status = pause ? 'Detenido' : 'En ejecución';
    svc.pausedByKerno = pause;
    if (pause) {
      this.ramUsedMb = Math.max(2400, this.ramUsedMb - 115);
    } else {
      this.ramUsedMb = Math.min(this.ramTotalMb - 1500, this.ramUsedMb + 95);
    }
    const snapId = `snap_${Date.now()}`;
    this.snapshots.unshift({
      id: snapId,
      createdAt: new Date().toISOString(),
      kind: 'services',
      label: `${pause ? 'Pausar' : 'Restaurar'} servicio: ${svc.displayName}`,
      itemsCount: 1,
      payload: { serviceName, previousPaused: !pause },
    });
    return {
      serviceName: svc.name,
      newStatus: svc.status,
      snapshotId: snapId,
      message: pause
        ? `${svc.displayName} pausado temporalmente.`
        : `${svc.displayName} restaurado correctamente.`,
    };
  }

  async restoreAllServices(): Promise<number> {
    await delay(240);
    let count = 0;
    for (const s of this.services) {
      if (s.pausedByKerno) {
        s.pausedByKerno = false;
        s.status = 'En ejecución';
        count += 1;
      }
    }
    return count;
  }

  async scanStorage(): Promise<StorageScanResult> {
    await delay(360);
    const total = this.storageCategories.reduce((acc, c) => acc + c.sizeBytes, 0);
    const quick = this.storageCategories
      .filter((c) => c.quickCleanSelected)
      .reduce((acc, c) => acc + c.sizeBytes, 0);
    return {
      categories: this.storageCategories.map((c) => ({ ...c })),
      totalReclaimableBytes: total,
      quickCleanBytes: quick,
      scannedAt: new Date().toISOString(),
    };
  }

  async updateQuickCleanPreset(categoryIds: string[]): Promise<string[]> {
    const allowed: string[] = [];
    for (const cat of this.storageCategories) {
      const selected = cat.safeForQuickClean && categoryIds.includes(cat.id);
      cat.quickCleanSelected = selected;
      if (selected) allowed.push(cat.id);
    }
    return allowed;
  }

  async cleanStorage(categoryIds: string[], createRestorePoint: boolean): Promise<StorageCleanResult> {
    await delay(650);
    if (createRestorePoint) {
      this.lastRestorePoint = new Date().toISOString();
    }
    let totalFreed = 0;
    let totalFiles = 0;
    const items = [];
    for (const id of categoryIds) {
      const cat = this.storageCategories.find((c) => c.id === id);
      if (!cat) continue;
      const freed = cat.sizeBytes;
      const removed = cat.fileCount;
      totalFreed += freed;
      totalFiles += removed;
      cat.sizeBytes = 0;
      cat.fileCount = 0;
      items.push({
        categoryId: cat.id,
        name: cat.name,
        freedBytes: freed,
        filesRemoved: removed,
        skippedLocked: cat.id === 'user_temp' ? 4 : 0,
        status: 'ok',
        note: cat.id === 'winsxs_dism' ? 'DISM StartComponentCleanup completado.' : null,
      });
    }
    this.diskFreeGb = Math.min(this.diskTotalGb - 40, this.diskFreeGb + totalFreed / GB);
    return {
      totalFreedBytes: totalFreed,
      totalFilesRemoved: totalFiles,
      items,
      restorePointCreated: createRestorePoint,
      durationMs: 642,
    };
  }

  async runQuickClean(): Promise<StorageCleanResult> {
    const ids = this.storageCategories.filter((c) => c.quickCleanSelected).map((c) => c.id);
    return this.cleanStorage(ids, false);
  }

  async analyzeDisk(rootPath: string): Promise<DiskAnalysisResult> {
    await delay(320);
    const norm = rootPath.trim() || 'C:\\';
    const tree: Record<string, DiskAnalysisResult> = {
      'C:\\': {
        rootPath: 'C:\\',
        totalBytes: Math.round(392.7 * GB),
        scannedFiles: 318420,
        durationMs: 312,
        children: [
          { name: 'Games', path: 'C:\\Games', sizeBytes: Math.round(148.4 * GB), fileCount: 42110, isDir: true, percentOfParent: 37.8 },
          { name: 'Users', path: 'C:\\Users', sizeBytes: Math.round(112.6 * GB), fileCount: 98420, isDir: true, percentOfParent: 28.7 },
          { name: 'Program Files', path: 'C:\\Program Files', sizeBytes: Math.round(68.2 * GB), fileCount: 84210, isDir: true, percentOfParent: 17.4 },
          { name: 'Windows', path: 'C:\\Windows', sizeBytes: Math.round(34.5 * GB), fileCount: 74180, isDir: true, percentOfParent: 8.8 },
          { name: 'ProgramData', path: 'C:\\ProgramData', sizeBytes: Math.round(16.8 * GB), fileCount: 19500, isDir: true, percentOfParent: 4.3 },
          { name: 'pagefile.sys', path: 'C:\\pagefile.sys', sizeBytes: Math.round(12.2 * GB), fileCount: 1, isDir: false, percentOfParent: 3.1 },
        ],
        largestFiles: [
          { name: 'Cyberpunk2077_basegame.archive', path: 'C:\\Games\\Steam\\Cyberpunk 2077\\archive\\pc\\content\\basegame_4_gamedata.archive', sizeBytes: Math.round(24.6 * GB), extension: 'archive' },
          { name: 'EldenRing_Data0.bdt', path: 'C:\\Games\\Steam\\ELDEN RING\\Game\\Data0.bdt', sizeBytes: Math.round(18.4 * GB), extension: 'bdt' },
          { name: 'pagefile.sys', path: 'C:\\pagefile.sys', sizeBytes: Math.round(12.2 * GB), extension: 'sys' },
          { name: 'Proyecto_4K_Render.mov', path: 'C:\\Users\\Usuario\\Videos\\Proyecto_4K_Render.mov', sizeBytes: Math.round(9.8 * GB), extension: 'mov' },
          { name: 'Ubuntu_Dev_WSL.vhdx', path: 'C:\\Users\\Usuario\\AppData\\Local\\Packages\\CanonicalGroupLimited\\ext4.vhdx', sizeBytes: Math.round(8.4 * GB), extension: 'vhdx' },
        ],
      },
      'C:\\Users': {
        rootPath: 'C:\\Users',
        totalBytes: Math.round(112.6 * GB),
        scannedFiles: 98420,
        durationMs: 210,
        children: [
          { name: 'Usuario\\Videos', path: 'C:\\Users\\Usuario\\Videos', sizeBytes: Math.round(42.1 * GB), fileCount: 284, isDir: true, percentOfParent: 37.4 },
          { name: 'Usuario\\AppData', path: 'C:\\Users\\Usuario\\AppData', sizeBytes: Math.round(34.8 * GB), fileCount: 76320, isDir: true, percentOfParent: 30.9 },
          { name: 'Usuario\\Downloads', path: 'C:\\Users\\Usuario\\Downloads', sizeBytes: Math.round(21.4 * GB), fileCount: 1420, isDir: true, percentOfParent: 19.0 },
          { name: 'Usuario\\Documents', path: 'C:\\Users\\Usuario\\Documents', sizeBytes: Math.round(14.3 * GB), fileCount: 20396, isDir: true, percentOfParent: 12.7 },
        ],
        largestFiles: [
          { name: 'Proyecto_4K_Render.mov', path: 'C:\\Users\\Usuario\\Videos\\Proyecto_4K_Render.mov', sizeBytes: Math.round(9.8 * GB), extension: 'mov' },
          { name: 'ext4.vhdx', path: 'C:\\Users\\Usuario\\AppData\\Local\\Packages\\CanonicalGroupLimited\\ext4.vhdx', sizeBytes: Math.round(8.4 * GB), extension: 'vhdx' },
          { name: 'Win11_24H2_ISO.iso', path: 'C:\\Users\\Usuario\\Downloads\\Win11_24H2_ISO.iso', sizeBytes: Math.round(5.7 * GB), extension: 'iso' },
        ],
      },
    };
    return tree[norm] ?? tree['C:\\'];
  }

  async scanDuplicates(folders: string[], _minSizeKb: number): Promise<DuplicateScanResult> {
    await delay(460);
    const groups = this.duplicateGroups.map((g) => ({ ...g, files: g.files.map((f) => ({ ...f })) }));
    return {
      scannedFolders: folders.length > 0 ? folders : ['C:\\Users\\Usuario\\Downloads', 'C:\\Users\\Usuario\\Documents', 'C:\\Users\\Usuario\\Videos'],
      groups,
      totalWastedBytes: groups.reduce((acc, g) => acc + g.wastedBytes, 0),
      totalDuplicateFiles: groups.reduce((acc, g) => acc + Math.max(0, g.files.length - 1), 0),
      durationMs: 448,
    };
  }

  async deleteDuplicates(paths: string[], permanent: boolean): Promise<DuplicateDeleteResult> {
    await delay(260);
    let deletedCount = 0;
    let freedBytes = 0;
    const toRemove = new Set(paths);

    this.duplicateGroups = this.duplicateGroups
      .map((g) => {
        const remaining = g.files.filter((f) => {
          if (toRemove.has(f.path)) {
            deletedCount += 1;
            freedBytes += g.sizeBytes;
            return false;
          }
          return true;
        });
        return {
          ...g,
          files: remaining,
          wastedBytes: g.sizeBytes * Math.max(0, remaining.length - 1),
        };
      })
      .filter((g) => g.files.length >= 2);

    if (permanent) {
      this.diskFreeGb = Math.min(this.diskTotalGb - 40, this.diskFreeGb + freedBytes / GB);
    }

    return {
      deletedCount,
      freedBytes,
      sentToRecycleBin: !permanent,
      failedPaths: [],
    };
  }

  async getPowerState(): Promise<PowerState> {
    const active = this.activeProfileId === this.batteryProfile.id ? this.batteryProfile : this.acProfile;
    const temp =
      !active.turboBoostEnabled && active.maxCpuPercent <= 80
        ? 'Fresco y silencioso (Turbo desactivado)'
        : active.maxCpuPercent <= 90
          ? 'Equilibrado'
          : 'Máxima potencia (Turbo activo)';

    return {
      battery: {
        hasBattery: true,
        isAcOnline: this.isAcOnline,
        percent: this.batteryPercent,
        isCharging: this.isAcOnline && this.batteryPercent < 100,
        remainingMinutes: this.isAcOnline ? null : 318,
      },
      autoSwitchEnabled: this.autoSwitchPower,
      activeProfileId: this.activeProfileId,
      overrideActive: this.overridePower,
      acProfile: { ...this.acProfile },
      batteryProfile: { ...this.batteryProfile },
      currentWindowsPlan: this.activeProfileId === 'battery_eco' ? 'Economizador' : 'Alto rendimiento',
      estimatedTempProfile: temp,
    };
  }

  async updatePowerConfig(
    autoSwitchEnabled: boolean,
    acProfile: PowerProfileConfig,
    batteryProfile: PowerProfileConfig,
  ): Promise<PowerState> {
    this.autoSwitchPower = autoSwitchEnabled;
    this.acProfile = { ...acProfile };
    this.batteryProfile = { ...batteryProfile };
    this.snapshots.unshift({
      id: `snap_${Date.now()}`,
      createdAt: new Date().toISOString(),
      kind: 'power',
      label: 'Configuración de energía AC / Batería',
      itemsCount: 2,
      payload: {},
    });
    if (!this.overridePower) {
      this.activeProfileId = this.isAcOnline ? this.acProfile.id : this.batteryProfile.id;
    }
    return this.getPowerState();
  }

  async activatePowerProfile(profileId: string): Promise<PowerState> {
    this.activeProfileId = profileId;
    this.overridePower = null;
    return this.getPowerState();
  }

  async clearPowerOverride(): Promise<PowerState> {
    this.overridePower = null;
    this.activeProfileId = this.isAcOnline ? this.acProfile.id : this.batteryProfile.id;
    return this.getPowerState();
  }

  /** Simulation-only helper so users can test AC <-> Battery automatic switching in preview */
  async simulateChargerToggle(): Promise<PowerState> {
    this.isAcOnline = !this.isAcOnline;
    if (this.autoSwitchPower && !this.overridePower) {
      this.activeProfileId = this.isAcOnline ? this.acProfile.id : this.batteryProfile.id;
      if (!this.isAcOnline && this.batteryProfile.trimRamOnSwitch) {
        await this.purgeRam();
      }
    }
    return this.getPowerState();
  }

  async getSafetyStatus(): Promise<SafetyStatus> {
    return {
      isElevated: this.isElevated,
      elevatedTaskInstalled: this.elevatedTaskInstalled,
      startupShellTaskInstalled: this.startupShellEnabled,
      snapshotsCount: this.snapshots.length,
      lastRestorePoint: this.lastRestorePoint,
      wakeHotkey: 'Ctrl + Shift + Space',
      emergencyHotkey: 'Ctrl + Alt + Shift + E',
    };
  }

  async installElevatedTask(): Promise<string> {
    await delay(250);
    this.elevatedTaskInstalled = true;
    this.isElevated = true;
    return 'Tarea elevada silenciosa instalada. Kerno podrá optimizar sin avisos UAC repetitivos.';
  }

  async setStartupShell(enabled: boolean): Promise<string> {
    await delay(200);
    this.startupShellEnabled = enabled;
    return enabled
      ? 'Arranque directo en Modo Launcher activado. Mantén Shift al iniciar sesión para entrar al escritorio normal.'
      : 'Arranque directo en Modo Launcher desactivado.';
  }

  async createRestorePoint(description?: string): Promise<string> {
    await delay(500);
    this.lastRestorePoint = new Date().toISOString();
    return `Punto de Restauración creado: "${description || 'Kerno - Respaldo previo a optimización'}"`;
  }

  async listSnapshots(): Promise<SnapshotEntry[]> {
    return [...this.snapshots];
  }

  async createSnapshot(label?: string): Promise<SnapshotEntry> {
    const snap: SnapshotEntry = {
      id: `snap_${Date.now()}`,
      createdAt: new Date().toISOString(),
      kind: 'full',
      label: label?.trim() || 'Snapshot manual completo (servicios, inicio y energía)',
      itemsCount: this.services.length + this.startupItems.length + 2,
      payload: {},
    };
    this.snapshots.unshift(snap);
    return snap;
  }

  async restoreSnapshot(snapshotId: string): Promise<string> {
    await delay(260);
    const snap = this.snapshots.find((s) => s.id === snapshotId);
    if (!snap) throw new Error('Snapshot no encontrado.');
    await this.restoreAllServices();
    return `Snapshot "${snap.label}" restaurado en 1 clic.`;
  }
  private appearance: AppearanceConfig = {
    theme: 'dark',
    wallpaperMode: 'preset',
    wallpaperPreset: 'bloom-dark',
    customWallpaperPath: null,
    wallpaperBlur: 0,
    showDesktopWidgets: false,
    dockMagnification: true,
  };

  async getAppearance(): Promise<AppearanceConfig> {
    return { ...this.appearance };
  }

  async updateAppearance(next: AppearanceConfig): Promise<AppearanceConfig> {
    this.appearance = { ...next };
    return { ...this.appearance };
  }

  async getWindowsWallpaper(): Promise<WallpaperInfo> {
    return {
      dataUrl: null,
      sourcePath: 'C:\\Windows\\Web\\Wallpaper\\Windows\\img19.jpg',
    };
  }

  async loadCustomWallpaper(path: string): Promise<WallpaperInfo> {
    return {
      dataUrl: null,
      sourcePath: path,
    };
  }
}

export const mockEngine = new MockKernoEngine();
