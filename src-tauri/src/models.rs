use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemMetrics {
    pub ram_total_mb: u64,
    pub ram_used_mb: u64,
    pub ram_available_mb: u64,
    pub ram_percent: f32,
    pub cpu_percent: f32,
    pub disk_total_gb: f64,
    pub disk_free_gb: f64,
    pub disk_used_percent: f32,
    pub process_count: usize,
    pub kerno_rss_mb: f32,
    pub uptime_seconds: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatteryInfo {
    pub has_battery: bool,
    pub is_ac_online: bool,
    pub percent: u8,
    pub is_charging: bool,
    pub remaining_minutes: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiInfo {
    pub connected: bool,
    pub ssid: Option<String>,
    pub signal_percent: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemControlsState {
    pub volume_percent: u8,
    pub is_muted: bool,
    pub brightness_percent: u8,
    pub brightness_supported: bool,
    pub battery: BatteryInfo,
    pub wifi: WifiInfo,
    #[serde(default)]
    pub bluetooth_enabled: bool,
    #[serde(default)]
    pub active_audio_device: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetwork {
    pub ssid: String,
    pub signal_percent: u8,
    pub secured: bool,
    pub connected: bool,
    pub known: bool,
    pub auth: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiState {
    pub available: bool,
    pub enabled: bool,
    pub connected: bool,
    pub ssid: Option<String>,
    pub signal_percent: u8,
    pub interface_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BluetoothDevice {
    pub id: String,
    pub name: String,
    pub address: String,
    pub device_type: String, // "audio" | "input" | "phone" | "gamepad" | "other"
    pub connected: bool,
    pub paired: bool,
    pub battery_percent: Option<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BluetoothState {
    pub available: bool,
    pub enabled: bool,
    pub devices: Vec<BluetoothDevice>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioOutputDevice {
    pub id: String,
    pub name: String,
    pub is_default: bool,
    pub device_type: String, // "speakers" | "headphones" | "hdmi" | "usb" | "other"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectivityState {
    pub wifi: WifiState,
    pub bluetooth: BluetoothState,
    pub audio_outputs: Vec<AudioOutputDevice>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DesktopItemKind {
    App,
    File,
    Folder,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopItem {
    pub id: String,
    pub label: String,
    pub target_path: String,
    pub kind: DesktopItemKind,
    #[serde(default)]
    pub app_id: Option<String>,
    pub position_index: usize,
    #[serde(default)]
    pub is_synced_from_windows: bool,
    #[serde(default)]
    pub icon_data_url: Option<String>,
    #[serde(default)]
    pub extension: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DesktopConfig {
    pub sync_windows_desktop: bool,
    pub single_click_open: bool,
    #[serde(default)]
    pub hidden_synced_paths: Vec<String>,
    #[serde(default)]
    pub items: Vec<DesktopItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopState {
    pub sync_windows_desktop: bool,
    pub single_click_open: bool,
    pub windows_desktop_path: Option<String>,
    pub items: Vec<DesktopItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopItemProperties {
    pub label: String,
    pub path: String,
    pub kind: DesktopItemKind,
    pub size_bytes: u64,
    pub modified: Option<String>,
    pub created: Option<String>,
    pub extension: Option<String>,
    pub item_count: Option<u64>,
    pub is_synced_from_windows: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenDesktopResult {
    pub action: String, // "opened" | "open_folder"
    pub path: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickAccessPlace {
    pub id: String,
    pub label: String,
    pub path: String,
    pub icon: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfo {
    pub name: String,
    pub mount_point: String,
    pub drive_type: String, // "fixed" | "removable" | "network"
    pub total_bytes: u64,
    pub free_bytes: u64,
    pub is_removable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileSidebarData {
    pub quick_access: Vec<QuickAccessPlace>,
    pub drives: Vec<DriveInfo>,
    pub recycle_bin_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub modified: Option<String>,
    pub extension: Option<String>,
    pub hidden: bool,
    #[serde(default)]
    pub icon_data_url: Option<String>,
    #[serde(default)]
    pub original_location: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectoryListing {
    pub path: String,
    pub parent_path: Option<String>,
    pub entries: Vec<FileEntry>,
    pub total_items: usize,
    pub is_recycle_bin: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileTransferProgress {
    pub operation_id: String,
    pub op: String, // "copy" | "move"
    pub current_item: String,
    pub completed_items: usize,
    pub total_items: usize,
    pub bytes_done: u64,
    pub total_bytes: u64,
    pub done: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasteResult {
    pub copied_or_moved: usize,
    pub skipped: usize,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunningWindow {
    pub hwnd: u64,
    pub pid: u32,
    pub title: String,
    pub process_name: String,
    pub memory_mb: u64,
    #[serde(default)]
    pub executable: Option<String>,
    #[serde(default)]
    pub icon_data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShellStatus {
    pub launcher_mode_active: bool,
    pub explorer_running: bool,
    pub explorer_mode: String, // "oem_compatible" | "kill_explorer"
    pub ui_unload_enabled: bool,
    pub is_elevated: bool,
    pub startup_shell_enabled: bool,
    pub elevated_task_installed: bool,
    pub running_app_name: Option<String>,
    pub running_app_pid: Option<u32>,
    pub platform: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HardwareOsdEvent {
    pub kind: String, // "volume" | "brightness"
    pub value: u8,
    pub muted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum AppSource {
    StartMenu,
    Steam,
    Epic,
    Xbox,
    Gog,
    Manual,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum AppPowerOverride {
    Auto,
    Turbo,
    Balanced,
    Eco,
}

impl Default for AppPowerOverride {
    fn default() -> Self {
        Self::Auto
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppProfile {
    pub clean_ram_before_launch: bool,
    pub power_override: AppPowerOverride,
    pub unload_ui_while_running: bool,
    pub pause_optional_services: bool,
}

impl Default for AppProfile {
    fn default() -> Self {
        Self {
            clean_ram_before_launch: true,
            power_override: AppPowerOverride::Auto,
            unload_ui_while_running: true,
            pause_optional_services: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppEntry {
    pub id: String,
    pub name: String,
    pub executable: String,
    pub args: Option<String>,
    pub working_dir: Option<String>,
    pub source: AppSource,
    pub category: String,
    pub favorite: bool,
    pub last_launched: Option<String>,
    pub launch_count: u32,
    #[serde(default)]
    pub icon_data_url: Option<String>,
    pub profile: AppProfile,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddAppInput {
    pub name: String,
    pub executable: String,
    pub args: Option<String>,
    pub category: Option<String>,
    pub favorite: Option<bool>,
    pub profile: Option<AppProfile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchResult {
    pub launched: bool,
    pub app_id: String,
    pub app_name: String,
    pub pid: Option<u32>,
    pub ram_freed_mb: u64,
    pub power_applied: Option<String>,
    pub ui_unloaded: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RamProcessInfo {
    pub pid: u32,
    pub name: String,
    pub memory_mb: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RamOverview {
    pub total_mb: u64,
    pub used_mb: u64,
    pub available_mb: u64,
    pub standby_estimate_mb: u64,
    pub percent_used: f32,
    pub top_processes: Vec<RamProcessInfo>,
    pub paused_services_count: usize,
    pub is_elevated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RamPurgeResult {
    pub before_used_mb: u64,
    pub after_used_mb: u64,
    pub freed_mb: u64,
    pub processes_trimmed: usize,
    pub standby_purged: bool,
    pub elevated_used: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupItem {
    pub id: String,
    pub name: String,
    pub command: String,
    pub location: String,
    pub enabled: bool,
    pub impact: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceItem {
    pub name: String,
    pub display_name: String,
    pub description: String,
    pub category: String,
    pub status: String,
    pub safe_to_pause: bool,
    pub paused_by_kerno: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceActionResult {
    pub service_name: String,
    pub new_status: String,
    pub snapshot_id: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageCategory {
    pub id: String,
    pub name: String,
    pub description: String,
    pub group: String, // "cache" | "system"
    pub size_bytes: u64,
    pub file_count: u64,
    pub safe_for_quick_clean: bool,
    pub quick_clean_selected: bool,
    pub requires_admin: bool,
    pub paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageScanResult {
    pub categories: Vec<StorageCategory>,
    pub total_reclaimable_bytes: u64,
    pub quick_clean_bytes: u64,
    pub scanned_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageCleanItemResult {
    pub category_id: String,
    pub name: String,
    pub freed_bytes: u64,
    pub files_removed: u64,
    pub skipped_locked: u64,
    pub status: String,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageCleanResult {
    pub total_freed_bytes: u64,
    pub total_files_removed: u64,
    pub items: Vec<StorageCleanItemResult>,
    pub restore_point_created: bool,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskNode {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub file_count: u64,
    pub is_dir: bool,
    pub percent_of_parent: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LargeFileEntry {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub extension: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskAnalysisResult {
    pub root_path: String,
    pub total_bytes: u64,
    pub scanned_files: u64,
    pub children: Vec<DiskNode>,
    pub largest_files: Vec<LargeFileEntry>,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateFile {
    pub path: String,
    pub name: String,
    pub folder: String,
    pub modified: String,
    pub keep_recommended: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateGroup {
    pub hash: String,
    pub size_bytes: u64,
    pub wasted_bytes: u64,
    pub files: Vec<DuplicateFile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateScanResult {
    pub scanned_folders: Vec<String>,
    pub groups: Vec<DuplicateGroup>,
    pub total_wasted_bytes: u64,
    pub total_duplicate_files: usize,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateDeleteResult {
    pub deleted_count: usize,
    pub freed_bytes: u64,
    pub sent_to_recycle_bin: bool,
    pub failed_paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PowerProfileConfig {
    pub id: String,
    pub name: String,
    pub windows_plan_guid: String,
    pub max_cpu_percent: u8,
    pub turbo_boost_enabled: bool,
    pub trim_ram_on_switch: bool,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PowerState {
    pub battery: BatteryInfo,
    pub auto_switch_enabled: bool,
    pub active_profile_id: String,
    pub override_active: Option<String>,
    pub ac_profile: PowerProfileConfig,
    pub battery_profile: PowerProfileConfig,
    pub current_windows_plan: String,
    pub estimated_temp_profile: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotEntry {
    pub id: String,
    pub created_at: String,
    pub kind: String, // "services" | "startup" | "power" | "full"
    pub label: String,
    pub items_count: usize,
    pub payload: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SafetyStatus {
    pub is_elevated: bool,
    pub elevated_task_installed: bool,
    pub startup_shell_task_installed: bool,
    pub snapshots_count: usize,
    pub last_restore_point: Option<String>,
    pub wake_hotkey: String,
    pub emergency_hotkey: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceConfig {
    pub theme: String,          // "dark" | "light"
    pub wallpaper_mode: String, // "windows" | "preset" | "custom"
    pub wallpaper_preset: String,
    pub custom_wallpaper_path: Option<String>,
    pub wallpaper_blur: u8,
    pub show_desktop_widgets: bool,
    pub dock_magnification: bool,
}

impl Default for AppearanceConfig {
    fn default() -> Self {
        Self {
            theme: "dark".into(),
            wallpaper_mode: "windows".into(),
            wallpaper_preset: "bloom-dark".into(),
            custom_wallpaper_path: None,
            wallpaper_blur: 0,
            show_desktop_widgets: false,
            dock_magnification: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperInfo {
    pub data_url: Option<String>,
    pub source_path: Option<String>,
}

fn default_explorer_mode() -> String {
    "oem_compatible".into()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KernoConfig {
    pub auto_switch_power: bool,
    pub unload_ui_in_launcher_mode: bool,
    pub startup_shell_enabled: bool,
    #[serde(default = "default_explorer_mode")]
    pub explorer_mode: String,
    pub quick_clean_categories: Vec<String>,
    pub ac_profile: PowerProfileConfig,
    pub battery_profile: PowerProfileConfig,
    pub paused_services_by_kerno: Vec<String>,
    pub custom_apps: Vec<AppEntry>,
    pub app_overrides: std::collections::HashMap<String, AppProfileOverrideStored>,
    pub last_restore_point: Option<String>,
    #[serde(default)]
    pub appearance: AppearanceConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppProfileOverrideStored {
    pub favorite: bool,
    pub launch_count: u32,
    pub last_launched: Option<String>,
    pub profile: AppProfile,
}

impl Default for KernoConfig {
    fn default() -> Self {
        Self {
            auto_switch_power: true,
            unload_ui_in_launcher_mode: true,
            startup_shell_enabled: false,
            explorer_mode: default_explorer_mode(),
            quick_clean_categories: vec![
                "user_temp".into(),
                "windows_temp".into(),
                "browsers_cache".into(),
                "shader_cache".into(),
                "apps_dev_cache".into(),
                "crash_dumps".into(),
                "recycle_bin".into(),
            ],
            ac_profile: PowerProfileConfig {
                id: "ac_turbo".into(),
                name: "Máximo Rendimiento (Enchufada)".into(),
                windows_plan_guid: "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c".into(),
                max_cpu_percent: 100,
                turbo_boost_enabled: true,
                trim_ram_on_switch: false,
                description: "CPU al 100%, Turbo Boost activo y plan de alto rendimiento para juegos y apps pesadas.".into(),
            },
            battery_profile: PowerProfileConfig {
                id: "battery_eco".into(),
                name: "Ahorro y Baja Temperatura (Batería)".into(),
                windows_plan_guid: "a1841308-3541-4fab-bc81-f71556f20b4a".into(),
                max_cpu_percent: 72,
                turbo_boost_enabled: false,
                trim_ram_on_switch: true,
                description: "Limita CPU máxima y desactiva Turbo Boost para reducir calor, ruido de ventiladores y alargar la batería.".into(),
            },
            paused_services_by_kerno: Vec::new(),
            custom_apps: Vec::new(),
            app_overrides: std::collections::HashMap::new(),
            last_restore_point: None,
            appearance: AppearanceConfig::default(),
        }
    }
}
