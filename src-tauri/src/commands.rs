use crate::core::{apps, power, ram, safety, shell, storage};
use crate::models::{
    AddAppInput, AppEntry, AppProfile, AppearanceConfig, DiskAnalysisResult, DuplicateDeleteResult,
    DuplicateScanResult, LaunchResult, PowerProfileConfig, PowerState, RamOverview, RamPurgeResult,
    RunningWindow, SafetyStatus, ServiceActionResult, ServiceItem, ShellStatus, SnapshotEntry,
    StartupItem, StorageCleanResult, StorageScanResult, SystemControlsState, SystemMetrics,
    WallpaperInfo,
};
use crate::state::AppState;
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn get_system_metrics() -> Result<SystemMetrics, String> {
    tokio::task::spawn_blocking(shell::collect_system_metrics)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_system_controls() -> Result<SystemControlsState, String> {
    tokio::task::spawn_blocking(shell::get_system_controls)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_volume(percent: u8) -> Result<u8, String> {
    shell::set_system_volume(percent)
}

#[tauri::command]
pub fn set_mute(muted: bool) -> Result<bool, String> {
    shell::set_system_mute(muted)
}

#[tauri::command]
pub async fn set_brightness(percent: u8) -> Result<u8, String> {
    tokio::task::spawn_blocking(move || shell::set_system_brightness(percent))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn get_shell_status(state: State<'_, AppState>) -> ShellStatus {
    shell::get_shell_status(&state)
}

#[tauri::command]
pub fn enter_launcher_mode(app: AppHandle, state: State<'_, AppState>) -> Result<ShellStatus, String> {
    shell::enter_launcher_mode(&app, &state)
}

#[tauri::command]
pub fn exit_launcher_mode(app: AppHandle, state: State<'_, AppState>) -> Result<ShellStatus, String> {
    shell::exit_launcher_mode(&app, &state)
}

#[tauri::command]
pub fn set_ui_unload_enabled(state: State<'_, AppState>, enabled: bool) -> Result<bool, String> {
    {
        let mut cfg = state
            .config
            .lock()
            .map_err(|_| "No se pudo bloquear la configuración.".to_string())?;
        cfg.unload_ui_in_launcher_mode = enabled;
    }
    state.save_config()?;
    Ok(enabled)
}

#[tauri::command]
pub fn set_explorer_mode(state: State<'_, AppState>, mode: String) -> Result<ShellStatus, String> {
    shell::set_explorer_mode(&state, &mode)
}

#[tauri::command]
pub async fn list_running_windows() -> Result<Vec<RunningWindow>, String> {
    tokio::task::spawn_blocking(shell::list_running_windows)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn focus_window(hwnd: u64) -> Result<(), String> {
    shell::focus_window(hwnd)
}

#[tauri::command]
pub fn close_window(hwnd: u64) -> Result<(), String> {
    shell::close_window(hwnd)
}

#[tauri::command]
pub fn execute_power_action(
    action: String,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<String, String> {
    shell::execute_power_action(&action, &app, &state)
}

// --- App Catalog & Launcher ---

#[tauri::command]
pub async fn scan_apps(state: State<'_, AppState>) -> Result<Vec<AppEntry>, String> {
    let entries = apps::scan_installed_apps(&state);
    Ok(entries)
}

#[tauri::command]
pub fn add_manual_app(state: State<'_, AppState>, input: AddAppInput) -> Result<AppEntry, String> {
    apps::add_manual_app(&state, input)
}

#[tauri::command]
pub fn remove_manual_app(state: State<'_, AppState>, app_id: String) -> Result<(), String> {
    apps::remove_manual_app(&state, &app_id)
}

#[tauri::command]
pub fn update_app_profile(
    state: State<'_, AppState>,
    app_id: String,
    favorite: bool,
    profile: AppProfile,
) -> Result<(), String> {
    apps::update_app_profile(&state, &app_id, favorite, profile)
}

#[tauri::command]
pub fn launch_app(
    app: AppHandle,
    state: State<'_, AppState>,
    entry: AppEntry,
) -> Result<LaunchResult, String> {
    apps::launch_app(&app, &state, entry)
}

// --- RAM Optimizer ---

#[tauri::command]
pub fn get_ram_overview(state: State<'_, AppState>) -> RamOverview {
    ram::get_ram_overview(&state)
}

#[tauri::command]
pub async fn purge_ram() -> Result<RamPurgeResult, String> {
    tokio::task::spawn_blocking(ram::purge_ram_deep)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn list_startup_items() -> Result<Vec<StartupItem>, String> {
    tokio::task::spawn_blocking(ram::list_startup_items)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn toggle_startup_item(
    state: State<'_, AppState>,
    item_id: String,
    enabled: bool,
) -> Result<String, String> {
    ram::toggle_startup_item(&state, &item_id, enabled)
}

#[tauri::command]
pub fn list_services(state: State<'_, AppState>) -> Vec<ServiceItem> {
    ram::list_optional_services(&state)
}

#[tauri::command]
pub fn toggle_service(
    state: State<'_, AppState>,
    service_name: String,
    pause: bool,
) -> Result<ServiceActionResult, String> {
    ram::set_service_paused(&state, &service_name, pause)
}

#[tauri::command]
pub fn restore_all_services(state: State<'_, AppState>) -> Result<usize, String> {
    ram::restore_all_paused_services(&state)
}

// --- Storage Optimizer ---

#[tauri::command]
pub fn scan_storage(state: State<'_, AppState>) -> StorageScanResult {
    storage::scan_storage_categories(&state)
}

#[tauri::command]
pub fn update_quick_clean_preset(
    state: State<'_, AppState>,
    category_ids: Vec<String>,
) -> Result<Vec<String>, String> {
    storage::update_quick_clean_preset(&state, category_ids)
}

#[tauri::command]
pub fn clean_storage(
    state: State<'_, AppState>,
    category_ids: Vec<String>,
    create_restore_point: bool,
) -> Result<StorageCleanResult, String> {
    storage::clean_storage_categories(&state, category_ids, create_restore_point)
}

#[tauri::command]
pub fn run_quick_clean(state: State<'_, AppState>) -> Result<StorageCleanResult, String> {
    let preset: Vec<String> = state
        .config
        .lock()
        .map(|c| c.quick_clean_categories.clone())
        .unwrap_or_default();
    storage::clean_storage_categories(&state, preset, false)
}

#[tauri::command]
pub async fn analyze_disk(root_path: String) -> Result<DiskAnalysisResult, String> {
    tokio::task::spawn_blocking(move || storage::analyze_disk_space(root_path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn scan_duplicates(
    folders: Vec<String>,
    min_size_kb: u64,
) -> Result<DuplicateScanResult, String> {
    tokio::task::spawn_blocking(move || storage::scan_duplicates(folders, min_size_kb))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn delete_duplicates(
    paths: Vec<String>,
    permanent: bool,
) -> Result<DuplicateDeleteResult, String> {
    tokio::task::spawn_blocking(move || storage::delete_duplicate_files(paths, permanent))
        .await
        .map_err(|e| e.to_string())
}

// --- Power & Thermal ---

#[tauri::command]
pub fn get_power_state(state: State<'_, AppState>) -> PowerState {
    power::get_power_state(&state)
}

#[tauri::command]
pub fn update_power_config(
    state: State<'_, AppState>,
    auto_switch_enabled: bool,
    ac_profile: PowerProfileConfig,
    battery_profile: PowerProfileConfig,
) -> Result<PowerState, String> {
    power::update_power_config(&state, auto_switch_enabled, ac_profile, battery_profile)
}

#[tauri::command]
pub fn activate_power_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<PowerState, String> {
    power::activate_profile_by_id(&state, &profile_id)
}

#[tauri::command]
pub fn clear_power_override(state: State<'_, AppState>) -> Result<PowerState, String> {
    power::clear_app_override(&state)
}

// --- Safety, UAC Tasks & Snapshots ---

#[tauri::command]
pub fn get_safety_status(state: State<'_, AppState>) -> SafetyStatus {
    safety::get_safety_status(&state)
}

#[tauri::command]
pub fn install_elevated_task() -> Result<String, String> {
    safety::install_elevated_task()
}

#[tauri::command]
pub fn set_startup_shell(state: State<'_, AppState>, enabled: bool) -> Result<String, String> {
    safety::set_startup_shell_task(&state, enabled)
}

#[tauri::command]
pub fn create_restore_point(
    state: State<'_, AppState>,
    description: Option<String>,
) -> Result<String, String> {
    safety::create_windows_restore_point(&state, description)
}

#[tauri::command]
pub fn list_snapshots(state: State<'_, AppState>) -> Vec<SnapshotEntry> {
    state.list_snapshots()
}

#[tauri::command]
pub fn create_snapshot(
    state: State<'_, AppState>,
    label: Option<String>,
) -> Result<SnapshotEntry, String> {
    safety::create_manual_snapshot(&state, label)
}

#[tauri::command]
pub fn restore_snapshot(state: State<'_, AppState>, snapshot_id: String) -> Result<String, String> {
    safety::restore_snapshot(&state, &snapshot_id)
}

// --- Appearance & Wallpaper ---

#[tauri::command]
pub fn get_appearance(state: State<'_, AppState>) -> AppearanceConfig {
    shell::get_appearance(&state)
}

#[tauri::command]
pub fn update_appearance(
    app: AppHandle,
    state: State<'_, AppState>,
    appearance: AppearanceConfig,
) -> Result<AppearanceConfig, String> {
    shell::update_appearance(&app, &state, appearance)
}

#[tauri::command]
pub async fn get_windows_wallpaper() -> Result<WallpaperInfo, String> {
    tokio::task::spawn_blocking(shell::get_windows_wallpaper)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn load_custom_wallpaper(path: String) -> Result<WallpaperInfo, String> {
    tokio::task::spawn_blocking(move || shell::load_custom_wallpaper(&path))
        .await
        .map_err(|e| e.to_string())?
}

