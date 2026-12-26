use crate::models::{
    AddAppInput, AppEntry, AppPowerOverride, AppProfile, AppProfileOverrideStored, AppSource,
    LaunchResult,
};
use crate::state::AppState;
use chrono::Utc;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Manager};
use uuid::Uuid;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
use crate::core::shell::CREATE_NO_WINDOW;

fn make_stable_id(source: &str, key: &str) -> String {
    let cleaned: String = key
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();
    format!("{source}_{cleaned}")
}

fn infer_category(name: &str, source: &AppSource) -> String {
    match source {
        AppSource::Steam | AppSource::Epic | AppSource::Gog => return "Juegos".to_string(),
        _ => {}
    }
    let lower = name.to_lowercase();
    if lower.contains("code")
        || lower.contains("studio")
        || lower.contains("terminal")
        || lower.contains("docker")
        || lower.contains("git")
        || lower.contains("intellij")
        || lower.contains("pycharm")
    {
        "Desarrollo".to_string()
    } else if lower.contains("chrome")
        || lower.contains("edge")
        || lower.contains("firefox")
        || lower.contains("brave")
        || lower.contains("opera")
        || lower.contains("discord")
        || lower.contains("telegram")
        || lower.contains("whatsapp")
        || lower.contains("slack")
    {
        "Navegación y Chat".to_string()
    } else if lower.contains("obs")
        || lower.contains("photoshop")
        || lower.contains("premiere")
        || lower.contains("blender")
        || lower.contains("davinci")
        || lower.contains("spotify")
        || lower.contains("vlc")
        || lower.contains("gimp")
    {
        "Creatividad y Media".to_string()
    } else if lower.contains("game") || lower.contains("xbox") || lower.contains("steam") || lower.contains("epic") {
        "Juegos".to_string()
    } else {
        "Aplicaciones".to_string()
    }
}

fn is_noise_shortcut(name: &str) -> bool {
    let l = name.to_lowercase();
    let skip_words = [
        "uninstall",
        "desinstalar",
        "readme",
        "léeme",
        "leeme",
        "help",
        "ayuda",
        "manual",
        "documentation",
        "website",
        "web site",
        "license",
        "licencia",
        "changelog",
        "release notes",
        "report a bug",
        "kerno",
    ];
    skip_words.iter().any(|w| l.contains(w))
}

fn scan_start_menu() -> Vec<AppEntry> {
    let mut results = Vec::new();
    let mut roots: Vec<PathBuf> = Vec::new();

    if let Ok(pd) = std::env::var("ProgramData") {
        roots.push(PathBuf::from(pd).join(r"Microsoft\Windows\Start Menu\Programs"));
    }
    if let Ok(ad) = std::env::var("APPDATA") {
        roots.push(PathBuf::from(ad).join(r"Microsoft\Windows\Start Menu\Programs"));
    }

    let mut seen_names: HashSet<String> = HashSet::new();

    for root in roots {
        if !root.exists() {
            continue;
        }
        for entry in walkdir::WalkDir::new(&root)
            .max_depth(3)
            .into_iter()
            .flatten()
        {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_lowercase();
            if ext != "lnk" {
                continue;
            }
            let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            let name = stem.trim().to_string();
            if name.is_empty() || is_noise_shortcut(&name) {
                continue;
            }
            let norm = name.to_lowercase();
            if !seen_names.insert(norm) {
                continue;
            }

            let source = AppSource::StartMenu;
            let category = infer_category(&name, &source);
            let exec_str = path.to_string_lossy().to_string();
            results.push(AppEntry {
                id: make_stable_id("start", &name),
                name,
                executable: exec_str,
                args: None,
                working_dir: path.parent().map(|p| p.to_string_lossy().to_string()),
                source,
                category,
                favorite: false,
                last_launched: None,
                launch_count: 0,
                icon_data_url: None,
                profile: AppProfile::default(),
            });
        }
    }

    results
}

fn parse_vdf_value(line: &str, key: &str) -> Option<String> {
    let trimmed = line.trim();
    let quoted_key = format!("\"{key}\"");
    if !trimmed.to_lowercase().starts_with(&quoted_key.to_lowercase()) {
        return None;
    }
    let rest = trimmed[quoted_key.len()..].trim();
    let mut parts = rest.split('"');
    parts.next()?;
    let val = parts.next()?;
    Some(val.replace("\\\\", "\\"))
}

fn find_steam_icon_data_url(appid: &str) -> Option<String> {
    let cache_dir = PathBuf::from(r"C:\Program Files (x86)\Steam\appcache\librarycache");
    if !cache_dir.exists() {
        return None;
    }
    let direct_candidates = [
        cache_dir.join(format!("{appid}_icon.jpg")),
        cache_dir.join(format!("{appid}_icon.png")),
    ];
    for c in direct_candidates {
        if let Some(url) = crate::core::shell::encode_image_as_data_url(&c, 2 * 1024 * 1024) {
            return Some(url);
        }
    }
    // Newer Steam stores per-app icon files inside librarycache/<appid>/
    let sub = cache_dir.join(appid);
    if let Ok(entries) = fs::read_dir(sub) {
        for e in entries.flatten() {
            let p = e.path();
            let name = p
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_lowercase();
            if (name.ends_with(".jpg") || name.ends_with(".png"))
                && !name.contains("hero")
                && !name.contains("library_600x900")
            {
                if let Some(url) = crate::core::shell::encode_image_as_data_url(&p, 2 * 1024 * 1024) {
                    return Some(url);
                }
            }
        }
    }
    None
}

fn scan_steam_games() -> Vec<AppEntry> {
    let mut results = Vec::new();
    let mut library_paths: Vec<PathBuf> = Vec::new();

    let default_steam = PathBuf::from(r"C:\Program Files (x86)\Steam");
    if default_steam.exists() {
        library_paths.push(default_steam.join("steamapps"));
        let vdf = default_steam.join("steamapps").join("libraryfolders.vdf");
        if let Ok(content) = fs::read_to_string(vdf) {
            for line in content.lines() {
                if let Some(p) = parse_vdf_value(line, "path") {
                    let candidate = PathBuf::from(p).join("steamapps");
                    if candidate.exists() && !library_paths.contains(&candidate) {
                        library_paths.push(candidate);
                    }
                }
            }
        }
    }

    let mut seen_ids = HashSet::new();

    for lib in library_paths {
        let Ok(entries) = fs::read_dir(&lib) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let fname = path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("");
            if !fname.starts_with("appmanifest_") || !fname.ends_with(".acf") {
                continue;
            }
            let Ok(content) = fs::read_to_string(&path) else {
                continue;
            };
            let mut appid = None;
            let mut name = None;
            for line in content.lines() {
                if appid.is_none() {
                    appid = parse_vdf_value(line, "appid");
                }
                if name.is_none() {
                    name = parse_vdf_value(line, "name");
                }
            }
            if let (Some(id), Some(game_name)) = (appid, name) {
                let lower = game_name.to_lowercase();
                if lower.contains("steamworks common")
                    || lower.contains("proton ")
                    || lower.contains("steam linux runtime")
                    || !seen_ids.insert(id.clone())
                {
                    continue;
                }
                let icon_data_url = find_steam_icon_data_url(&id);
                results.push(AppEntry {
                    id: format!("steam_{id}"),
                    name: game_name,
                    executable: format!("steam://rungameid/{id}"),
                    args: None,
                    working_dir: None,
                    source: AppSource::Steam,
                    category: "Juegos".to_string(),
                    favorite: false,
                    last_launched: None,
                    launch_count: 0,
                    icon_data_url,
                    profile: AppProfile {
                        clean_ram_before_launch: true,
                        power_override: AppPowerOverride::Turbo,
                        unload_ui_while_running: true,
                        pause_optional_services: true,
                    },
                });
            }
        }
    }

    results
}

fn scan_epic_games() -> Vec<AppEntry> {
    let mut results = Vec::new();
    let manifests_dir = PathBuf::from(
        std::env::var("ProgramData").unwrap_or_else(|_| r"C:\ProgramData".to_string()),
    )
    .join(r"Epic\EpicGamesLauncher\Data\Manifests");

    let Ok(entries) = fs::read_dir(&manifests_dir) else {
        return results;
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("item") {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
            continue;
        };
        let Some(display_name) = val.get("DisplayName").and_then(|v| v.as_str()) else {
            continue;
        };
        let Some(app_name) = val.get("AppName").and_then(|v| v.as_str()) else {
            continue;
        };

        let install_loc = val
            .get("InstallLocation")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());

        results.push(AppEntry {
            id: make_stable_id("epic", app_name),
            name: display_name.to_string(),
            executable: format!(
                "com.epicgames.launcher://apps/{app_name}?action=launch&silent=true"
            ),
            args: None,
            working_dir: install_loc,
            source: AppSource::Epic,
            category: "Juegos".to_string(),
            favorite: false,
            last_launched: None,
            launch_count: 0,
            icon_data_url: None,
            profile: AppProfile {
                clean_ram_before_launch: true,
                power_override: AppPowerOverride::Turbo,
                unload_ui_while_running: true,
                pause_optional_services: true,
            },
        });
    }

    results
}

#[cfg(windows)]
fn scan_gog_games() -> Vec<AppEntry> {
    let mut results = Vec::new();
    let script = r#"
Get-ChildItem 'HKLM:\SOFTWARE\WOW6432Node\GOG.com\Games' -ErrorAction SilentlyContinue | ForEach-Object {
    $p = Get-ItemProperty $_.PSPath
    if ($p.gameName -and $p.exe) {
        [PSCustomObject]@{ id = $_.PSChildName; name = $p.gameName; exe = $p.exe; dir = $p.workingDir }
    }
} | ConvertTo-Json -Compress
"#;

    let out = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    if let Ok(output) = out {
        let raw = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if !raw.is_empty() {
            let parsed: Option<Vec<serde_json::Value>> =
                if raw.starts_with('[') {
                    serde_json::from_str(&raw).ok()
                } else {
                    serde_json::from_str::<serde_json::Value>(&raw).ok().map(|v| vec![v])
                };
            if let Some(items) = parsed {
                for item in items {
                    let Some(name) = item.get("name").and_then(|v| v.as_str()) else {
                        continue;
                    };
                    let Some(exe) = item.get("exe").and_then(|v| v.as_str()) else {
                        continue;
                    };
                    let gid = item.get("id").and_then(|v| v.as_str()).unwrap_or(name);
                    results.push(AppEntry {
                        id: make_stable_id("gog", gid),
                        name: name.to_string(),
                        executable: exe.to_string(),
                        args: None,
                        working_dir: item.get("dir").and_then(|v| v.as_str()).map(|s| s.to_string()),
                        source: AppSource::Gog,
                        category: "Juegos".to_string(),
                        favorite: false,
                        last_launched: None,
                        launch_count: 0,
                        icon_data_url: None,
                        profile: AppProfile {
                            clean_ram_before_launch: true,
                            power_override: AppPowerOverride::Turbo,
                            unload_ui_while_running: true,
                            pause_optional_services: true,
                        },
                    });
                }
            }
        }
    }
    results
}

#[cfg(not(windows))]
fn scan_gog_games() -> Vec<AppEntry> {
    Vec::new()
}

#[cfg(windows)]
fn scan_xbox_uwp_apps() -> Vec<AppEntry> {
    let mut results = Vec::new();
    let script = r#"
Get-StartApps | Where-Object { $_.AppID -like '*!*' -and $_.Name -notmatch '^(Microsoft|Windows|Cortana|Get Help|Feedback|Tips|Clock|Calculator|Camera|Weather|Mail|Maps)' } | Select-Object -First 40 | ConvertTo-Json -Compress
"#;
    let out = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    if let Ok(output) = out {
        let raw = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if !raw.is_empty() {
            let parsed: Option<Vec<serde_json::Value>> =
                if raw.starts_with('[') {
                    serde_json::from_str(&raw).ok()
                } else {
                    serde_json::from_str::<serde_json::Value>(&raw).ok().map(|v| vec![v])
                };
            if let Some(items) = parsed {
                for item in items {
                    let Some(name) = item.get("Name").and_then(|v| v.as_str()) else {
                        continue;
                    };
                    let Some(app_id) = item.get("AppID").and_then(|v| v.as_str()) else {
                        continue;
                    };
                    if is_noise_shortcut(name) {
                        continue;
                    }
                    let source = AppSource::Xbox;
                    let category = infer_category(name, &source);
                    results.push(AppEntry {
                        id: make_stable_id("xbox", app_id),
                        name: name.to_string(),
                        executable: format!("shell:AppsFolder\\{app_id}"),
                        args: None,
                        working_dir: None,
                        source,
                        category,
                        favorite: false,
                        last_launched: None,
                        launch_count: 0,
                        icon_data_url: None,
                        profile: AppProfile::default(),
                    });
                }
            }
        }
    }
    results
}

#[cfg(not(windows))]
fn scan_xbox_uwp_apps() -> Vec<AppEntry> {
    Vec::new()
}

/// Extracts and caches real native PNG icons for .exe and .lnk applications in a single fast Windows batch pass.
#[cfg(windows)]
fn populate_native_icons(state: &AppState, apps: &mut [AppEntry]) {
    let cache_dir = state.data_dir.join("icon-cache");
    let _ = fs::create_dir_all(&cache_dir);

    let mut to_extract: Vec<serde_json::Value> = Vec::new();

    for app in apps.iter_mut() {
        if app.icon_data_url.is_some() {
            continue;
        }
        let png_path = cache_dir.join(format!("{}.png", app.id));
        if png_path.exists() {
            app.icon_data_url = crate::core::shell::encode_image_as_data_url(&png_path, 512 * 1024);
            continue;
        }
        let lower = app.executable.to_lowercase();
        if (lower.ends_with(".exe") || lower.ends_with(".lnk")) && Path::new(&app.executable).exists() {
            if to_extract.len() < 80 {
                to_extract.push(serde_json::json!({
                    "id": app.id,
                    "src": app.executable,
                    "out": png_path.to_string_lossy().to_string()
                }));
            }
        }
    }

    if to_extract.is_empty() {
        return;
    }

    let manifest_path = std::env::temp_dir().join("kerno_icon_jobs.json");
    if let Ok(json) = serde_json::to_string(&to_extract) {
        if fs::write(&manifest_path, json).is_ok() {
            let ps_script = format!(
                r#"
Add-Type -AssemblyName System.Drawing
$shell = New-Object -ComObject WScript.Shell
$jobs = Get-Content -Raw -Encoding UTF8 '{}' | ConvertFrom-Json
foreach ($j in $jobs) {{
  try {{
    $target = $j.src
    if ($target -like '*.lnk') {{
      $sc = $shell.CreateShortcut($target)
      if ($sc.TargetPath -and (Test-Path $sc.TargetPath)) {{
        $target = $sc.TargetPath
      }}
    }}
    $ico = [System.Drawing.Icon]::ExtractAssociatedIcon($target)
    if ($ico) {{
      $bmp = $ico.ToBitmap()
      $bmp.Save($j.out, [System.Drawing.Imaging.ImageFormat]::Png)
      $bmp.Dispose()
      $ico.Dispose()
    }}
  }} catch {{}}
}}
"#,
                manifest_path.to_string_lossy().replace('\'', "''")
            );

            let _ = Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", &ps_script])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
            let _ = fs::remove_file(&manifest_path);
        }
    }

    // Load newly extracted cached PNGs
    for app in apps.iter_mut() {
        if app.icon_data_url.is_none() {
            let png_path = cache_dir.join(format!("{}.png", app.id));
            if png_path.exists() {
                app.icon_data_url =
                    crate::core::shell::encode_image_as_data_url(&png_path, 512 * 1024);
            }
        }
    }
}

#[cfg(not(windows))]
fn populate_native_icons(_state: &AppState, _apps: &mut [AppEntry]) {}

/// Scans all supported sources (Start Menu, Steam, Epic, GOG, Xbox/UWP) and merges user manual apps + profiles + native icons.
pub fn scan_installed_apps(state: &AppState) -> Vec<AppEntry> {
    let mut apps = Vec::new();
    apps.extend(scan_steam_games());
    apps.extend(scan_epic_games());
    apps.extend(scan_gog_games());
    apps.extend(scan_xbox_uwp_apps());
    apps.extend(scan_start_menu());

    if let Ok(cfg) = state.config.lock() {
        // Append custom manual apps
        apps.extend(cfg.custom_apps.clone());

        // Apply saved overrides (favorites, launch stats, per-app profiles)
        for app in &mut apps {
            if let Some(ov) = cfg.app_overrides.get(&app.id) {
                app.favorite = ov.favorite;
                app.launch_count = ov.launch_count;
                app.last_launched = ov.last_launched.clone();
                app.profile = ov.profile.clone();
            }
        }
    }

    // Deduplicate by id while keeping priority order
    let mut seen = HashSet::new();
    apps.retain(|a| seen.insert(a.id.clone()));

    // Populate real cached native icons on Windows 11
    populate_native_icons(state, &mut apps);

    // Sort: favorites first, then most launched, then alphabetically
    apps.sort_by(|a, b| {
        b.favorite
            .cmp(&a.favorite)
            .then_with(|| b.launch_count.cmp(&a.launch_count))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    apps
}

pub fn add_manual_app(state: &AppState, input: AddAppInput) -> Result<AppEntry, String> {
    let clean_name = input.name.trim().to_string();
    let clean_exec = input.executable.trim().to_string();
    if clean_name.is_empty() || clean_exec.is_empty() {
        return Err("Debes indicar un nombre y una ruta de ejecutable válida.".to_string());
    }

    let working_dir = Path::new(&clean_exec)
        .parent()
        .map(|p| p.to_string_lossy().to_string());

    let mut entry = AppEntry {
        id: format!("manual_{}", Uuid::new_v4().simple()),
        name: clean_name.clone(),
        executable: clean_exec,
        args: input.args.filter(|s| !s.trim().is_empty()),
        working_dir,
        source: AppSource::Manual,
        category: input
            .category
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| infer_category(&clean_name, &AppSource::Manual)),
        favorite: input.favorite.unwrap_or(true),
        last_launched: None,
        launch_count: 0,
        icon_data_url: None,
        profile: input.profile.unwrap_or_default(),
    };

    populate_native_icons(state, std::slice::from_mut(&mut entry));

    {
        let mut cfg = state
            .config
            .lock()
            .map_err(|_| "No se pudo bloquear la configuración.".to_string())?;
        // Persist entry without storing huge base64 icon string inside config.json (it's cached in icon-cache/)
        let mut to_store = entry.clone();
        to_store.icon_data_url = None;
        cfg.custom_apps.push(to_store);
    }
    state.save_config()?;
    Ok(entry)
}

pub fn remove_manual_app(state: &AppState, app_id: &str) -> Result<(), String> {
    {
        let mut cfg = state
            .config
            .lock()
            .map_err(|_| "No se pudo bloquear la configuración.".to_string())?;
        cfg.custom_apps.retain(|a| a.id != app_id);
        cfg.app_overrides.remove(app_id);
    }
    state.save_config()
}

pub fn update_app_profile(
    state: &AppState,
    app_id: &str,
    favorite: bool,
    profile: AppProfile,
) -> Result<(), String> {
    {
        let mut cfg = state
            .config
            .lock()
            .map_err(|_| "No se pudo bloquear la configuración.".to_string())?;

        if let Some(custom) = cfg.custom_apps.iter_mut().find(|a| a.id == app_id) {
            custom.favorite = favorite;
            custom.profile = profile.clone();
        }

        let entry = cfg
            .app_overrides
            .entry(app_id.to_string())
            .or_insert_with(|| AppProfileOverrideStored {
                favorite,
                launch_count: 0,
                last_launched: None,
                profile: profile.clone(),
            });
        entry.favorite = favorite;
        entry.profile = profile;
    }
    state.save_config()
}

/// Launches an app applying its optimization profile (RAM purge, optional services pause, power override)
/// and optionally unloads the WebView2 UI (~5 MB Rust watchdog) until the app exits or Ctrl+Shift+Space is pressed.
pub fn launch_app(app_handle: &AppHandle, state: &AppState, entry: AppEntry) -> Result<LaunchResult, String> {
    let mut ram_freed_mb = 0u64;
    let mut power_applied = None;
    let mut services_paused_for_app: Vec<String> = Vec::new();

    // 1. Pre-launch RAM optimization
    if entry.profile.clean_ram_before_launch {
        if let Ok(res) = crate::core::ram::purge_ram_deep() {
            ram_freed_mb = res.freed_mb;
        }
    }

    // 2. Optional background services pause (reversible on exit)
    if entry.profile.pause_optional_services {
        for svc in ["SysMain", "Spooler", "WSearch"] {
            if let Ok(res) = crate::core::ram::set_service_paused(state, svc, true) {
                if res.new_status == "Detenido" {
                    services_paused_for_app.push(svc.to_string());
                }
            }
        }
    }

    // 3. Per-app power override
    if entry.profile.power_override != AppPowerOverride::Auto {
        let label = crate::core::power::apply_app_override(state, &entry.profile.power_override)?;
        power_applied = Some(label);
    }

    // 4. Spawn target process
    let exec = entry.executable.trim();
    let is_uri_or_shortcut = exec.starts_with("steam://")
        || exec.starts_with("com.epicgames.launcher://")
        || exec.starts_with("shell:")
        || exec.to_lowercase().ends_with(".lnk");

    let mut spawned_child: Option<std::process::Child> = None;

    #[cfg(windows)]
    {
        if is_uri_or_shortcut {
            Command::new("cmd")
                .args(["/C", "start", "", exec])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| format!("No se pudo lanzar {}: {e}", entry.name))?;
        } else {
            let mut cmd = Command::new(exec);
            if let Some(ref wd) = entry.working_dir {
                if Path::new(wd).exists() {
                    cmd.current_dir(wd);
                }
            }
            if let Some(ref args) = entry.args {
                for arg in args.split_whitespace() {
                    cmd.arg(arg);
                }
            }
            let child = cmd
                .spawn()
                .map_err(|e| format!("No se pudo iniciar {}: {e}", entry.name))?;
            spawned_child = Some(child);
        }
    }

    #[cfg(not(windows))]
    {
        let _ = is_uri_or_shortcut;
    }

    let pid = spawned_child.as_ref().map(|c| c.id());

    // 5. Record launch stats
    {
        if let Ok(mut cfg) = state.config.lock() {
            let now = Utc::now().to_rfc3339();
            let ov = cfg
                .app_overrides
                .entry(entry.id.clone())
                .or_insert_with(|| AppProfileOverrideStored {
                    favorite: entry.favorite,
                    launch_count: entry.launch_count,
                    last_launched: None,
                    profile: entry.profile.clone(),
                });
            ov.launch_count = ov.launch_count.saturating_add(1);
            ov.last_launched = Some(now);
        }
        let _ = state.save_config();
    }

    if let (Ok(mut running), Some(p)) = (state.running_app.lock(), pid) {
        *running = Some((entry.name.clone(), p));
    }

    // 6. Unload WebView2 if in Launcher Mode and configured for minimal ~5 MB RAM footprint
    let should_unload = state.launcher_mode_active.load(Ordering::SeqCst)
        && entry.profile.unload_ui_while_running
        && state
            .config
            .lock()
            .map(|c| c.unload_ui_in_launcher_mode)
            .unwrap_or(true);

    // Watch child process so when it closes we restore power override, paused services, and wake UI
    if let Some(mut child) = spawned_child {
        let app_clone = app_handle.clone();
        let had_power_override = power_applied.is_some();
        let services_to_restore = services_paused_for_app.clone();
        let should_reopen_ui = should_unload;

        std::thread::spawn(move || {
            let _ = child.wait();
            if let Some(st) = app_clone.try_state::<AppState>() {
                if let Ok(mut running) = st.running_app.lock() {
                    *running = None;
                }
                if had_power_override {
                    let _ = crate::core::power::clear_app_override(&st);
                }
                for svc in services_to_restore {
                    let _ = crate::core::ram::set_service_paused(&st, &svc, false);
                }
                if should_reopen_ui {
                    crate::core::shell::recreate_or_show_main_window(&app_clone, &st, true);
                }
            }
        });
    }

    let ui_unloaded = if should_unload {
        let app_for_unload = app_handle.clone();
        // Give frontend 120ms to receive IPC response before tearing down WebView2
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(120));
            if let Some(st) = app_for_unload.try_state::<AppState>() {
                crate::core::shell::unload_main_window(&app_for_unload, &st);
            }
        });
        true
    } else {
        false
    };

    Ok(LaunchResult {
        launched: true,
        app_id: entry.id,
        app_name: entry.name.clone(),
        pid,
        ram_freed_mb,
        power_applied,
        ui_unloaded,
        message: if ui_unloaded {
            format!(
                "{} iniciado. Interfaz WebView2 descargada (~5 MB en Rust). Pulsa Ctrl+Shift+Space para despertar Kerno.",
                entry.name
            )
        } else {
            format!("{} iniciado correctamente.", entry.name)
        },
    })
}
