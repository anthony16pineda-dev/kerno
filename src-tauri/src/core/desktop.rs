use crate::core::icons::{extract_icon_for_file_or_ext_ctx, IconCacheCtx};
use crate::models::{
    DesktopConfig, DesktopItem, DesktopItemKind, DesktopItemProperties, DesktopState,
    OpenDesktopResult,
};
use crate::state::AppState;
use chrono::{DateTime, Utc};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::AppHandle;
use uuid::Uuid;

fn desktop_config_path(data_dir: &Path) -> PathBuf {
    data_dir.join("desktop_items.json")
}

pub fn load_desktop_config(state: &AppState) -> DesktopConfig {
    let path = desktop_config_path(&state.data_dir);
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<DesktopConfig>(&raw) {
            return cfg;
        }
    }
    DesktopConfig::default()
}

pub fn save_desktop_config(state: &AppState, cfg: &DesktopConfig) -> Result<(), String> {
    fs::create_dir_all(&state.data_dir).map_err(|e| e.to_string())?;
    let mut clean = cfg.clone();
    // Never bloat desktop_items.json with base64 icons; they live in icon-cache/
    for item in &mut clean.items {
        item.icon_data_url = None;
    }
    let json = serde_json::to_string_pretty(&clean).map_err(|e| e.to_string())?;
    fs::write(desktop_config_path(&state.data_dir), json).map_err(|e| e.to_string())
}

fn stable_synced_id(path: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(path.to_lowercase().as_bytes());
    let d = hasher.finalize();
    let mut hex = String::with_capacity(16);
    for b in &d[..8] {
        hex.push_str(&format!("{b:02x}"));
    }
    format!("win_desk_{hex}")
}

fn infer_kind(target_path: &str, requested: Option<DesktopItemKind>) -> DesktopItemKind {
    if let Some(k) = requested {
        return k;
    }
    let lower = target_path.to_lowercase();
    if lower.starts_with("shell:appsfolder\\")
        || lower.starts_with("steam://")
        || lower.starts_with("com.epicgames.launcher://")
        || lower.ends_with(".exe")
        || lower.ends_with(".lnk")
        || lower.ends_with(".url")
    {
        return DesktopItemKind::App;
    }
    if Path::new(target_path).is_dir() {
        return DesktopItemKind::Folder;
    }
    DesktopItemKind::File
}

fn extract_extension(target_path: &str, kind: &DesktopItemKind) -> Option<String> {
    if *kind == DesktopItemKind::Folder {
        return None;
    }
    Path::new(target_path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
}

fn friendly_label_from_path(target_path: &str) -> String {
    let p = Path::new(target_path);
    if p.is_dir() {
        return p
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(target_path)
            .to_string();
    }
    let lower = target_path.to_lowercase();
    if lower.ends_with(".lnk") || lower.ends_with(".url") || lower.ends_with(".exe") {
        if let Some(stem) = p.file_stem().and_then(|n| n.to_str()) {
            return stem.to_string();
        }
    }
    p.file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(target_path)
        .to_string()
}

pub fn list_desktop_state(state: &AppState) -> DesktopState {
    let cfg = load_desktop_config(state);
    let icon_ctx = IconCacheCtx::from_state(state);
    let win_desktop = dirs::desktop_dir();
    let win_desktop_str = win_desktop
        .as_ref()
        .map(|p| p.to_string_lossy().to_string());

    let mut items = cfg.items.clone();
    items.sort_by_key(|i| i.position_index);

    let mut seen_paths: HashSet<String> = items
        .iter()
        .map(|i| i.target_path.to_lowercase())
        .collect();
    let hidden_set: HashSet<String> = cfg
        .hidden_synced_paths
        .iter()
        .map(|p| p.to_lowercase())
        .collect();

    if cfg.sync_windows_desktop {
        if let Some(ref desk_dir) = win_desktop {
            if let Ok(entries) = fs::read_dir(desk_dir) {
                let mut synced: Vec<DesktopItem> = Vec::new();
                for entry in entries.flatten() {
                    let p = entry.path();
                    let fname = p
                        .file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or("")
                        .to_lowercase();
                    if fname.is_empty() || fname == "desktop.ini" || fname == "thumbs.db" {
                        continue;
                    }
                    let path_str = p.to_string_lossy().to_string();
                    let key = path_str.to_lowercase();
                    if seen_paths.contains(&key) || hidden_set.contains(&key) {
                        continue;
                    }
                    seen_paths.insert(key);
                    let kind = infer_kind(&path_str, None);
                    let extension = extract_extension(&path_str, &kind);
                    let label = friendly_label_from_path(&path_str);
                    synced.push(DesktopItem {
                        id: stable_synced_id(&path_str),
                        label,
                        target_path: path_str,
                        kind,
                        app_id: None,
                        position_index: 0,
                        is_synced_from_windows: true,
                        icon_data_url: None,
                        extension,
                    });
                }
                synced.sort_by(|a, b| a.label.to_lowercase().cmp(&b.label.to_lowercase()));
                let base_idx = items.len();
                for (offset, mut item) in synced.into_iter().enumerate() {
                    item.position_index = base_idx + offset;
                    items.push(item);
                }
            }
        }
    }

    // Populate real Windows associated icons via shared SHA-256 disk/memory cache
    for item in &mut items {
        let is_dir = item.kind == DesktopItemKind::Folder;
        item.icon_data_url =
            extract_icon_for_file_or_ext_ctx(&icon_ctx, &item.target_path, is_dir, 64);
    }

    DesktopState {
        sync_windows_desktop: cfg.sync_windows_desktop,
        single_click_open: cfg.single_click_open,
        windows_desktop_path: win_desktop_str,
        items,
    }
}

pub fn add_desktop_item(
    state: &AppState,
    label: Option<String>,
    target_path: String,
    kind: Option<DesktopItemKind>,
    app_id: Option<String>,
) -> Result<DesktopItem, String> {
    let clean_path = target_path.trim().to_string();
    if clean_path.is_empty() {
        return Err("La ruta del elemento no puede estar vacía.".to_string());
    }

    let mut cfg = load_desktop_config(state);
    // If previously hidden as synced, unhide it instead of duplicating
    cfg.hidden_synced_paths
        .retain(|p| !p.eq_ignore_ascii_case(&clean_path));

    if let Some(existing) = cfg
        .items
        .iter()
        .find(|i| i.target_path.eq_ignore_ascii_case(&clean_path))
    {
        let mut out = existing.clone();
        let icon_ctx = IconCacheCtx::from_state(state);
        out.icon_data_url = extract_icon_for_file_or_ext_ctx(
            &icon_ctx,
            &out.target_path,
            out.kind == DesktopItemKind::Folder,
            64,
        );
        return Ok(out);
    }

    let resolved_kind = infer_kind(&clean_path, kind);
    let extension = extract_extension(&clean_path, &resolved_kind);
    let clean_label = label
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| friendly_label_from_path(&clean_path));

    let item = DesktopItem {
        id: format!("desk_{}", Uuid::new_v4().simple()),
        label: clean_label,
        target_path: clean_path,
        kind: resolved_kind,
        app_id,
        position_index: cfg.items.len(),
        is_synced_from_windows: false,
        icon_data_url: None,
        extension,
    };

    cfg.items.push(item.clone());
    save_desktop_config(state, &cfg)?;

    let mut out = item;
    let icon_ctx = IconCacheCtx::from_state(state);
    out.icon_data_url = extract_icon_for_file_or_ext_ctx(
        &icon_ctx,
        &out.target_path,
        out.kind == DesktopItemKind::Folder,
        64,
    );
    Ok(out)
}

pub fn add_desktop_paths(state: &AppState, paths: Vec<String>) -> Result<DesktopState, String> {
    for path in paths {
        let _ = add_desktop_item(state, None, path, None, None);
    }
    Ok(list_desktop_state(state))
}

/// Removes an item from Kerno's desktop WITHOUT EVER deleting the original file on disk.
pub fn remove_desktop_item(
    state: &AppState,
    id: &str,
    target_path: Option<&str>,
) -> Result<DesktopState, String> {
    let mut cfg = load_desktop_config(state);
    let before = cfg.items.len();
    cfg.items.retain(|i| i.id != id);

    // If it wasn't a pinned item, it came from synced Windows Desktop — hide it locally without deleting from disk
    if cfg.items.len() == before {
        if let Some(p) = target_path {
            let trimmed = p.trim();
            if !trimmed.is_empty()
                && !cfg
                    .hidden_synced_paths
                    .iter()
                    .any(|h| h.eq_ignore_ascii_case(trimmed))
            {
                cfg.hidden_synced_paths.push(trimmed.to_string());
            }
        }
    }

    for (idx, item) in cfg.items.iter_mut().enumerate() {
        item.position_index = idx;
    }

    save_desktop_config(state, &cfg)?;
    Ok(list_desktop_state(state))
}

pub fn rename_desktop_item(
    state: &AppState,
    id: &str,
    new_label: &str,
) -> Result<DesktopState, String> {
    let trimmed = new_label.trim();
    if trimmed.is_empty() {
        return Err("La etiqueta no puede estar vacía.".to_string());
    }
    let mut cfg = load_desktop_config(state);
    if let Some(item) = cfg.items.iter_mut().find(|i| i.id == id) {
        item.label = trimmed.to_string();
        save_desktop_config(state, &cfg)?;
    } else {
        return Err("Solo se puede renombrar la etiqueta de accesos fijados en Kerno.".to_string());
    }
    Ok(list_desktop_state(state))
}

pub fn reorder_desktop_items(
    state: &AppState,
    ordered_ids: Vec<String>,
) -> Result<DesktopState, String> {
    let mut cfg = load_desktop_config(state);
    let mut reordered: Vec<DesktopItem> = Vec::with_capacity(cfg.items.len());
    for id in ordered_ids {
        if let Some(pos) = cfg.items.iter().position(|i| i.id == id) {
            reordered.push(cfg.items.remove(pos));
        }
    }
    reordered.extend(cfg.items.drain(..));
    for (idx, item) in reordered.iter_mut().enumerate() {
        item.position_index = idx;
    }
    cfg.items = reordered;
    save_desktop_config(state, &cfg)?;
    Ok(list_desktop_state(state))
}

pub fn set_desktop_settings(
    state: &AppState,
    sync_windows_desktop: bool,
    single_click_open: bool,
) -> Result<DesktopState, String> {
    let mut cfg = load_desktop_config(state);
    cfg.sync_windows_desktop = sync_windows_desktop;
    cfg.single_click_open = single_click_open;
    if sync_windows_desktop {
        // Keep hidden list unless user explicitly hides again? Preserving user's hidden list is safer.
    }
    save_desktop_config(state, &cfg)?;
    Ok(list_desktop_state(state))
}

#[cfg(windows)]
pub fn open_with_shell_execute(target: &str) -> Result<(), String> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::{w, PCWSTR};
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let wide: Vec<u16> = OsStr::new(target).encode_wide().chain(Some(0)).collect();
    unsafe {
        let res = ShellExecuteW(
            None,
            w!("open"),
            PCWSTR(wide.as_ptr()),
            None,
            None,
            SW_SHOWNORMAL,
        );
        if res.0 as isize <= 32 {
            return Err(format!(
                "Windows no pudo abrir «{target}» (código {}).",
                res.0 as isize
            ));
        }
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn open_with_shell_execute(_target: &str) -> Result<(), String> {
    Ok(())
}

pub fn open_desktop_item(
    app: &AppHandle,
    state: &AppState,
    item: DesktopItem,
) -> Result<OpenDesktopResult, String> {
    match item.kind {
        DesktopItemKind::Folder => {
            crate::core::files::open_file_explorer_window(
                app,
                state,
                Some(item.target_path.clone()),
            )?;
            Ok(OpenDesktopResult {
                action: "opened".to_string(),
                path: item.target_path,
                message: format!("Carpeta {} abierta en el Explorador de Kerno.", item.label),
            })
        }
        DesktopItemKind::App => {
            if let Some(ref aid) = item.app_id {
                let all_apps = crate::core::apps::scan_installed_apps(state);
                if let Some(found) = all_apps.into_iter().find(|a| &a.id == aid) {
                    let res = crate::core::apps::launch_app(app, state, found)?;
                    return Ok(OpenDesktopResult {
                        action: "opened".to_string(),
                        path: item.target_path,
                        message: res.message,
                    });
                }
            }
            open_with_shell_execute(&item.target_path)?;
            Ok(OpenDesktopResult {
                action: "opened".to_string(),
                path: item.target_path,
                message: format!("{} iniciado.", item.label),
            })
        }
        DesktopItemKind::File => {
            open_with_shell_execute(&item.target_path)?;
            Ok(OpenDesktopResult {
                action: "opened".to_string(),
                path: item.target_path,
                message: format!("Abriendo {}...", item.label),
            })
        }
    }
}

fn system_time_to_iso(t: std::io::Result<std::time::SystemTime>) -> Option<String> {
    let st = t.ok()?;
    let dt: DateTime<Utc> = st.into();
    Some(dt.to_rfc3339())
}

pub fn get_desktop_item_properties(
    path: &str,
    label: &str,
    kind: DesktopItemKind,
    is_synced_from_windows: bool,
) -> Result<DesktopItemProperties, String> {
    let p = Path::new(path);
    let extension = extract_extension(path, &kind);

    if let Ok(meta) = fs::metadata(p) {
        let item_count = if meta.is_dir() {
            fs::read_dir(p).ok().map(|rd| rd.count() as u64)
        } else {
            None
        };
        Ok(DesktopItemProperties {
            label: label.to_string(),
            path: path.to_string(),
            kind,
            size_bytes: if meta.is_dir() { 0 } else { meta.len() },
            modified: system_time_to_iso(meta.modified()),
            created: system_time_to_iso(meta.created()),
            extension,
            item_count,
            is_synced_from_windows,
        })
    } else {
        Ok(DesktopItemProperties {
            label: label.to_string(),
            path: path.to_string(),
            kind,
            size_bytes: 0,
            modified: None,
            created: None,
            extension,
            item_count: None,
            is_synced_from_windows,
        })
    }
}
