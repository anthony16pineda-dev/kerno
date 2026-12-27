use crate::models::{
    DiskAnalysisResult, DiskNode, DuplicateDeleteResult, DuplicateFile, DuplicateGroup,
    DuplicateScanResult, LargeFileEntry, StorageCategory, StorageCleanItemResult,
    StorageCleanResult, StorageScanResult,
};
use crate::state::AppState;
use chrono::{DateTime, Utc};
use rayon::prelude::*;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::Instant;
use walkdir::WalkDir;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
use crate::core::shell::CREATE_NO_WINDOW;

struct CategorySpec {
    id: &'static str,
    name: &'static str,
    description: &'static str,
    group: &'static str,
    safe_for_quick_clean: bool,
    requires_admin: bool,
}

const CATEGORY_SPECS: &[CategorySpec] = &[
    CategorySpec {
        id: "user_temp",
        name: "Temporales del usuario",
        description: "Archivos temporales creados por aplicaciones en %TEMP%.",
        group: "cache",
        safe_for_quick_clean: true,
        requires_admin: false,
    },
    CategorySpec {
        id: "windows_temp",
        name: "Temporales de Windows",
        description: "Archivos temporales del sistema en C:\\Windows\\Temp.",
        group: "cache",
        safe_for_quick_clean: true,
        requires_admin: true,
    },
    CategorySpec {
        id: "browsers_cache",
        name: "Caché de navegadores",
        description: "Solo caché multimedia y código (Edge, Chrome, Brave, Firefox, Opera). Nunca toca sesiones, cookies ni contraseñas.",
        group: "cache",
        safe_for_quick_clean: true,
        requires_admin: false,
    },
    CategorySpec {
        id: "shader_cache",
        name: "Caché de Shaders GPU / DirectX",
        description: "Cachés compilados de DirectX, NVIDIA, AMD e Intel (se regeneran solos al abrir juegos).",
        group: "cache",
        safe_for_quick_clean: true,
        requires_admin: false,
    },
    CategorySpec {
        id: "apps_dev_cache",
        name: "Caché de Discord, Steam y Dev",
        description: "Cachés web de Discord y Steam, además de cachés de paquetes npm y pip.",
        group: "cache",
        safe_for_quick_clean: true,
        requires_admin: false,
    },
    CategorySpec {
        id: "crash_dumps",
        name: "Volcados e informes de errores",
        description: "Archivos CrashDumps, Minidumps e informes de errores de Windows (WER).",
        group: "cache",
        safe_for_quick_clean: true,
        requires_admin: false,
    },
    CategorySpec {
        id: "recycle_bin",
        name: "Papelera de reciclaje",
        description: "Vacía de forma segura los archivos acumulados en la Papelera.",
        group: "cache",
        safe_for_quick_clean: true,
        requires_admin: false,
    },
    CategorySpec {
        id: "windows_update",
        name: "Caché de Windows Update",
        description: "Descargas viejas de actualizaciones en SoftwareDistribution\\Download.",
        group: "system",
        safe_for_quick_clean: false,
        requires_admin: true,
    },
    CategorySpec {
        id: "delivery_optimization",
        name: "Optimización de entrega",
        description: "Caché P2P de actualizaciones de Windows y Microsoft Store.",
        group: "system",
        safe_for_quick_clean: false,
        requires_admin: true,
    },
    CategorySpec {
        id: "winsxs_dism",
        name: "Almacén de componentes (WinSxS / DISM)",
        description: "Limpia versiones obsoletas de componentes de Windows mediante DISM seguro.",
        group: "system",
        safe_for_quick_clean: false,
        requires_admin: true,
    },
    CategorySpec {
        id: "windows_old",
        name: "Instalación previa (Windows.old)",
        description: "Respaldo de versiones anteriores de Windows si existe en C:\\Windows.old.",
        group: "system",
        safe_for_quick_clean: false,
        requires_admin: true,
    },
];

fn resolve_category_paths(id: &str) -> Vec<PathBuf> {
    let mut paths = Vec::new();
    let local_app = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_default();
    let roaming_app = std::env::var("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_default();
    let windir = std::env::var("WINDIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from(r"C:\Windows"));

    match id {
        "user_temp" => {
            paths.push(std::env::temp_dir());
        }
        "windows_temp" => {
            paths.push(windir.join("Temp"));
        }
        "browsers_cache" => {
            // Strictly cache-only subdirectories; NEVER cookies, Login Data, Bookmarks, or Local Storage
            let chromium_bases = [
                local_app.join(r"Microsoft\Edge\User Data"),
                local_app.join(r"Google\Chrome\User Data"),
                local_app.join(r"BraveSoftware\Brave-Browser\User Data"),
                local_app.join(r"Vivaldi\User Data"),
                roaming_app.join(r"Opera Software\Opera Stable"),
            ];
            for base in chromium_bases {
                if !base.exists() {
                    continue;
                }
                for sub in ["Default", "Profile 1", "Profile 2"] {
                    let p = base.join(sub);
                    if p.exists() {
                        paths.push(p.join(r"Cache\Cache_Data"));
                        paths.push(p.join("Code Cache"));
                        paths.push(p.join("GPUCache"));
                    }
                }
                // Opera stores Cache directly under Opera Stable
                let direct_cache = base.join(r"Cache\Cache_Data");
                if direct_cache.exists() {
                    paths.push(direct_cache);
                }
            }
            // Firefox cache2 (stored under LocalAppData, completely separate from roaming profile/passwords)
            let ff_profiles = local_app.join(r"Mozilla\Firefox\Profiles");
            if let Ok(entries) = fs::read_dir(ff_profiles) {
                for entry in entries.flatten() {
                    let c2 = entry.path().join("cache2");
                    if c2.exists() {
                        paths.push(c2);
                    }
                }
            }
        }
        "shader_cache" => {
            paths.push(local_app.join("D3DSCache"));
            paths.push(local_app.join(r"NVIDIA\DXCache"));
            paths.push(local_app.join(r"NVIDIA\GLCache"));
            paths.push(local_app.join(r"AMD\DxCache"));
            paths.push(local_app.join(r"Intel\ShaderCache"));
        }
        "apps_dev_cache" => {
            paths.push(roaming_app.join(r"discord\Cache\Cache_Data"));
            paths.push(roaming_app.join(r"discord\Code Cache"));
            paths.push(roaming_app.join(r"discord\GPUCache"));
            paths.push(local_app.join(r"Steam\htmlcache"));
            paths.push(PathBuf::from(r"C:\Program Files (x86)\Steam\appcache\httpcache"));
            paths.push(local_app.join("npm-cache"));
            paths.push(local_app.join(r"pip\Cache"));
        }
        "crash_dumps" => {
            paths.push(local_app.join("CrashDumps"));
            paths.push(windir.join("Minidump"));
            if let Ok(pd) = std::env::var("ProgramData") {
                paths.push(PathBuf::from(pd).join(r"Microsoft\Windows\WER\ReportArchive"));
            }
        }
        "windows_update" => {
            paths.push(windir.join(r"SoftwareDistribution\Download"));
        }
        "delivery_optimization" => {
            paths.push(windir.join(
                r"ServiceProfiles\NetworkService\AppData\Local\Microsoft\Windows\DeliveryOptimization\Cache",
            ));
        }
        "windows_old" => {
            paths.push(PathBuf::from(r"C:\Windows.old"));
        }
        _ => {}
    }

    paths.into_iter().filter(|p| p.exists()).collect()
}

fn measure_dir(path: &Path) -> (u64, u64) {
    let mut bytes = 0u64;
    let mut files = 0u64;
    for entry in WalkDir::new(path).follow_links(false).into_iter().flatten() {
        if entry.file_type().is_file() {
            if let Ok(meta) = entry.metadata() {
                bytes = bytes.saturating_add(meta.len());
                files = files.saturating_add(1);
            }
        }
    }
    (bytes, files)
}

#[cfg(windows)]
fn query_recycle_bin() -> (u64, u64) {
    use windows::Win32::UI::Shell::{SHQueryRecycleBinW, SHQUERYRBINFO};
    unsafe {
        let mut info = SHQUERYRBINFO {
            cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32,
            ..Default::default()
        };
        if SHQueryRecycleBinW(None, &mut info).is_ok() {
            return (info.i64Size.max(0) as u64, info.i64NumItems.max(0) as u64);
        }
    }
    (0, 0)
}

#[cfg(not(windows))]
fn query_recycle_bin() -> (u64, u64) {
    (0, 0)
}

#[cfg(windows)]
fn empty_recycle_bin_native() -> Result<(), String> {
    use windows::Win32::UI::Shell::{
        SHEmptyRecycleBinW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI, SHERB_NOSOUND,
    };
    unsafe {
        let _ = SHEmptyRecycleBinW(
            None,
            None,
            SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND,
        );
    }
    Ok(())
}

#[cfg(not(windows))]
fn empty_recycle_bin_native() -> Result<(), String> {
    Ok(())
}

/// Scans all storage cleanup categories in parallel and returns exact preview sizes.
pub fn scan_storage_categories(state: &AppState) -> StorageScanResult {
    let quick_preset: Vec<String> = state
        .config
        .lock()
        .map(|c| c.quick_clean_categories.clone())
        .unwrap_or_default();

    let categories: Vec<StorageCategory> = CATEGORY_SPECS
        .par_iter()
        .map(|spec| {
            let (size_bytes, file_count, path_strings) = if spec.id == "recycle_bin" {
                let (b, c) = query_recycle_bin();
                (b, c, vec!["Papelera de Windows".to_string()])
            } else if spec.id == "winsxs_dism" {
                // Estimate non-intrusively; DISM StartComponentCleanup cleans obsolete updates
                (0, 0, vec![r"C:\Windows\WinSxS (vía DISM)".to_string()])
            } else {
                let paths = resolve_category_paths(spec.id);
                let mut total_b = 0u64;
                let mut total_f = 0u64;
                for p in &paths {
                    let (b, f) = measure_dir(p);
                    total_b = total_b.saturating_add(b);
                    total_f = total_f.saturating_add(f);
                }
                let ps = paths
                    .iter()
                    .map(|p| p.to_string_lossy().to_string())
                    .collect();
                (total_b, total_f, ps)
            };

            let quick_selected = spec.safe_for_quick_clean
                && quick_preset.iter().any(|q| q == spec.id);

            StorageCategory {
                id: spec.id.to_string(),
                name: spec.name.to_string(),
                description: spec.description.to_string(),
                group: spec.group.to_string(),
                size_bytes,
                file_count,
                safe_for_quick_clean: spec.safe_for_quick_clean,
                quick_clean_selected: quick_selected,
                requires_admin: spec.requires_admin,
                paths: path_strings,
            }
        })
        .collect();

    let total_reclaimable_bytes = categories.iter().map(|c| c.size_bytes).sum();
    let quick_clean_bytes = categories
        .iter()
        .filter(|c| c.quick_clean_selected)
        .map(|c| c.size_bytes)
        .sum();

    StorageScanResult {
        categories,
        total_reclaimable_bytes,
        quick_clean_bytes,
        scanned_at: Utc::now().to_rfc3339(),
    }
}

fn clean_directory_contents(dir: &Path) -> (u64, u64, u64) {
    let mut freed = 0u64;
    let mut removed = 0u64;
    let mut skipped = 0u64;

    // Delete files first, then empty subdirectories bottom-up
    for entry in WalkDir::new(dir)
        .contents_first(true)
        .follow_links(false)
        .into_iter()
        .flatten()
    {
        let p = entry.path();
        if p == dir {
            continue;
        }
        if entry.file_type().is_file() {
            let sz = entry.metadata().map(|m| m.len()).unwrap_or(0);
            if fs::remove_file(p).is_ok() {
                freed = freed.saturating_add(sz);
                removed = removed.saturating_add(1);
            } else {
                skipped = skipped.saturating_add(1);
            }
        } else if entry.file_type().is_dir() {
            let _ = fs::remove_dir(p);
        }
    }

    (freed, removed, skipped)
}

pub fn update_quick_clean_preset(state: &AppState, category_ids: Vec<String>) -> Result<Vec<String>, String> {
    let allowed: Vec<String> = category_ids
        .into_iter()
        .filter(|id| {
            CATEGORY_SPECS
                .iter()
                .any(|s| s.id == id && s.safe_for_quick_clean)
        })
        .collect();

    {
        let mut cfg = state
            .config
            .lock()
            .map_err(|_| "No se pudo bloquear la configuración.".to_string())?;
        cfg.quick_clean_categories = allowed.clone();
    }
    state.save_config()?;
    Ok(allowed)
}

/// Cleans the selected categories (either custom selection or 1-click Quick Clean preset).
pub fn clean_storage_categories(
    state: &AppState,
    category_ids: Vec<String>,
    create_restore_point: bool,
) -> Result<StorageCleanResult, String> {
    let start = Instant::now();
    let mut restore_point_created = false;

    if create_restore_point {
        if crate::core::safety::create_windows_restore_point(
            state,
            Some("Kerno - Antes de limpieza de almacenamiento".to_string()),
        )
        .is_ok()
        {
            restore_point_created = true;
        }
    }

    let mut items = Vec::new();
    let mut total_freed = 0u64;
    let mut total_files = 0u64;

    for id in category_ids {
        let Some(spec) = CATEGORY_SPECS.iter().find(|s| s.id == id) else {
            continue;
        };

        if id == "recycle_bin" {
            let (before_bytes, before_count) = query_recycle_bin();
            let res = empty_recycle_bin_native();
            let (freed, removed, status, note) = if res.is_ok() {
                (before_bytes, before_count, "ok".to_string(), None)
            } else {
                (
                    0,
                    0,
                    "error".to_string(),
                    Some("No se pudo vaciar la Papelera.".to_string()),
                )
            };
            total_freed = total_freed.saturating_add(freed);
            total_files = total_files.saturating_add(removed);
            items.push(StorageCleanItemResult {
                category_id: id,
                name: spec.name.to_string(),
                freed_bytes: freed,
                files_removed: removed,
                skipped_locked: 0,
                status,
                note,
            });
            continue;
        }

        if id == "winsxs_dism" {
            #[cfg(windows)]
            {
                use std::process::Command;
                let out = Command::new("dism.exe")
                    .args(["/Online", "/Cleanup-Image", "/StartComponentCleanup"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output();
                let (status, note) = match out {
                    Ok(o) if o.status.success() => (
                        "ok".to_string(),
                        Some("DISM StartComponentCleanup finalizado correctamente.".to_string()),
                    ),
                    Ok(o) => (
                        "warning".to_string(),
                        Some(format!(
                            "DISM devolvió código {:?}. Asegúrate de ejecutar como Administrador.",
                            o.status.code()
                        )),
                    ),
                    Err(e) => ("error".to_string(), Some(format!("Error ejecutando DISM: {e}"))),
                };
                items.push(StorageCleanItemResult {
                    category_id: id,
                    name: spec.name.to_string(),
                    freed_bytes: 0,
                    files_removed: 0,
                    skipped_locked: 0,
                    status,
                    note,
                });
            }
            #[cfg(not(windows))]
            {
                items.push(StorageCleanItemResult {
                    category_id: id,
                    name: spec.name.to_string(),
                    freed_bytes: 0,
                    files_removed: 0,
                    skipped_locked: 0,
                    status: "ok".to_string(),
                    note: Some("DISM solo disponible en Windows 11.".to_string()),
                });
            }
            continue;
        }

        if id == "windows_update" {
            #[cfg(windows)]
            {
                use std::process::Command;
                let _ = Command::new("net")
                    .args(["stop", "wuauserv"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output();
            }
        }

        let paths = resolve_category_paths(&id);
        let mut cat_freed = 0u64;
        let mut cat_removed = 0u64;
        let mut cat_skipped = 0u64;

        for p in &paths {
            let (f, r, s) = clean_directory_contents(p);
            cat_freed = cat_freed.saturating_add(f);
            cat_removed = cat_removed.saturating_add(r);
            cat_skipped = cat_skipped.saturating_add(s);
        }

        if id == "windows_update" {
            #[cfg(windows)]
            {
                use std::process::Command;
                let _ = Command::new("net")
                    .args(["start", "wuauserv"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output();
            }
        }

        total_freed = total_freed.saturating_add(cat_freed);
        total_files = total_files.saturating_add(cat_removed);

        items.push(StorageCleanItemResult {
            category_id: id,
            name: spec.name.to_string(),
            freed_bytes: cat_freed,
            files_removed: cat_removed,
            skipped_locked: cat_skipped,
            status: "ok".to_string(),
            note: if cat_skipped > 0 {
                Some(format!("{cat_skipped} archivos en uso omitidos de forma segura."))
            } else {
                None
            },
        });
    }

    Ok(StorageCleanResult {
        total_freed_bytes: total_freed,
        total_files_removed: total_files,
        items,
        restore_point_created,
        duration_ms: start.elapsed().as_millis() as u64,
    })
}

/// Fast parallel Disk Space Analyzer returning sorted child folders/files and top 40 largest files.
pub fn analyze_disk_space(root_path: String) -> Result<DiskAnalysisResult, String> {
    let start = Instant::now();
    let root = if root_path.trim().is_empty() {
        dirs::home_dir().unwrap_or_else(|| PathBuf::from(r"C:\"))
    } else {
        PathBuf::from(&root_path)
    };

    if !root.exists() {
        return Err(format!("La ruta '{}' no existe.", root.display()));
    }

    let direct_entries: Vec<PathBuf> = fs::read_dir(&root)
        .map_err(|e| format!("No se pudo leer '{}': {e}", root.display()))?
        .flatten()
        .map(|e| e.path())
        .collect();

    let results: Vec<(DiskNode, Vec<LargeFileEntry>)> = direct_entries
        .into_par_iter()
        .filter_map(|p| {
            let meta = fs::symlink_metadata(&p).ok()?;
            if meta.file_type().is_symlink() {
                return None;
            }
            let name = p
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| p.to_string_lossy().to_string());

            if meta.is_file() {
                let sz = meta.len();
                let ext = p
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_lowercase();
                let large = if sz >= 20 * 1024 * 1024 {
                    vec![LargeFileEntry {
                        name: name.clone(),
                        path: p.to_string_lossy().to_string(),
                        size_bytes: sz,
                        extension: ext,
                    }]
                } else {
                    Vec::new()
                };
                return Some((
                    DiskNode {
                        name,
                        path: p.to_string_lossy().to_string(),
                        size_bytes: sz,
                        file_count: 1,
                        is_dir: false,
                        percent_of_parent: 0.0,
                    },
                    large,
                ));
            }

            if meta.is_dir() {
                let mut total_bytes = 0u64;
                let mut file_count = 0u64;
                let mut local_large: Vec<LargeFileEntry> = Vec::new();

                for entry in WalkDir::new(&p).follow_links(false).into_iter().flatten() {
                    if entry.file_type().is_file() {
                        if let Ok(m) = entry.metadata() {
                            let sz = m.len();
                            total_bytes = total_bytes.saturating_add(sz);
                            file_count = file_count.saturating_add(1);
                            if sz >= 25 * 1024 * 1024 {
                                let ep = entry.path();
                                local_large.push(LargeFileEntry {
                                    name: ep
                                        .file_name()
                                        .map(|n| n.to_string_lossy().to_string())
                                        .unwrap_or_default(),
                                    path: ep.to_string_lossy().to_string(),
                                    size_bytes: sz,
                                    extension: ep
                                        .extension()
                                        .and_then(|e| e.to_str())
                                        .unwrap_or("")
                                        .to_lowercase(),
                                });
                            }
                        }
                    }
                }

                local_large.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
                local_large.truncate(20);

                return Some((
                    DiskNode {
                        name,
                        path: p.to_string_lossy().to_string(),
                        size_bytes: total_bytes,
                        file_count,
                        is_dir: true,
                        percent_of_parent: 0.0,
                    },
                    local_large,
                ));
            }
            None
        })
        .collect();

    let mut children: Vec<DiskNode> = Vec::with_capacity(results.len());
    let mut largest_files: Vec<LargeFileEntry> = Vec::new();

    for (node, large) in results {
        children.push(node);
        largest_files.extend(large);
    }

    let total_bytes: u64 = children.iter().map(|c| c.size_bytes).sum();
    let scanned_files: u64 = children.iter().map(|c| c.file_count).sum();

    for child in &mut children {
        child.percent_of_parent = if total_bytes > 0 {
            ((child.size_bytes as f64 / total_bytes as f64) * 100.0) as f32
        } else {
            0.0
        };
    }

    children.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    children.truncate(60);

    largest_files.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    largest_files.truncate(40);

    Ok(DiskAnalysisResult {
        root_path: root.to_string_lossy().to_string(),
        total_bytes,
        scanned_files,
        children,
        largest_files,
        duration_ms: start.elapsed().as_millis() as u64,
    })
}

fn is_protected_system_folder(path: &Path) -> bool {
    let norm = path.to_string_lossy().to_lowercase();
    let blocked = [
        r"c:\windows",
        r"c:\program files",
        r"c:\program files (x86)",
        r"c:\programdata",
        "/usr",
        "/etc",
        "/bin",
        "/lib",
    ];
    blocked.iter().any(|b| norm == *b || norm.starts_with(&format!("{b}\\")) || norm.starts_with(&format!("{b}/")))
}

fn partial_sha256(path: &Path, file_size: u64) -> Option<String> {
    let mut f = File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65_536];
    let n1 = f.read(&mut buf).ok()?;
    hasher.update(&buf[..n1]);
    if file_size > 131_072 {
        f.seek(SeekFrom::End(-65_536)).ok()?;
        let n2 = f.read(&mut buf).ok()?;
        hasher.update(&buf[..n2]);
    }
    hasher.update(file_size.to_le_bytes());
    Some(format!("{:x}", hasher.finalize()))
}

fn full_sha256(path: &Path) -> Option<String> {
    let mut f = File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 131_072];
    loop {
        let n = f.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Some(format!("{:x}", hasher.finalize()))
}

/// Three-stage fast SHA-256 duplicate finder restricted safely to user-selected folders.
pub fn scan_duplicates(
    folders: Vec<String>,
    min_size_kb: u64,
) -> Result<DuplicateScanResult, String> {
    let start = Instant::now();
    let min_bytes = min_size_kb.max(10) * 1024;

    let target_dirs: Vec<PathBuf> = if folders.is_empty() {
        [
            dirs::download_dir(),
            dirs::document_dir(),
            dirs::picture_dir(),
            dirs::video_dir(),
        ]
        .into_iter()
        .flatten()
        .filter(|p| p.exists())
        .collect()
    } else {
        folders
            .into_iter()
            .map(PathBuf::from)
            .filter(|p| p.exists() && !is_protected_system_folder(p))
            .collect()
    };

    if target_dirs.is_empty() {
        return Err(
            "Selecciona al menos una carpeta de usuario válida (no se permiten carpetas del sistema)."
                .to_string(),
        );
    }

    // Stage 1: Group by exact file size
    let mut by_size: HashMap<u64, Vec<PathBuf>> = HashMap::new();
    for dir in &target_dirs {
        for entry in WalkDir::new(dir).follow_links(false).into_iter().flatten() {
            if !entry.file_type().is_file() {
                continue;
            }
            if let Ok(meta) = entry.metadata() {
                let sz = meta.len();
                if sz >= min_bytes {
                    by_size.entry(sz).or_default().push(entry.into_path());
                }
            }
        }
    }

    let size_candidates: Vec<(u64, PathBuf)> = by_size
        .into_iter()
        .filter(|(_, paths)| paths.len() >= 2)
        .flat_map(|(sz, paths)| paths.into_iter().map(move |p| (sz, p)))
        .collect();

    // Stage 2: Partial hash (head + tail 64KB) in parallel
    let partial_hashed: Vec<(String, u64, PathBuf)> = size_candidates
        .into_par_iter()
        .filter_map(|(sz, p)| partial_sha256(&p, sz).map(|h| (h, sz, p)))
        .collect();

    let mut by_partial: HashMap<String, Vec<(u64, PathBuf)>> = HashMap::new();
    for (h, sz, p) in partial_hashed {
        by_partial.entry(h).or_default().push((sz, p));
    }

    let full_candidates: Vec<(u64, PathBuf)> = by_partial
        .into_values()
        .filter(|v| v.len() >= 2)
        .flatten()
        .collect();

    // Stage 3: Full SHA-256 verification in parallel
    let full_hashed: Vec<(String, u64, PathBuf)> = full_candidates
        .into_par_iter()
        .filter_map(|(sz, p)| full_sha256(&p).map(|h| (h, sz, p)))
        .collect();

    let mut by_full: HashMap<String, (u64, Vec<PathBuf>)> = HashMap::new();
    for (h, sz, p) in full_hashed {
        by_full.entry(h).or_insert_with(|| (sz, Vec::new())).1.push(p);
    }

    let mut groups: Vec<DuplicateGroup> = by_full
        .into_iter()
        .filter(|(_, (_, paths))| paths.len() >= 2)
        .map(|(hash, (size_bytes, mut paths))| {
            // Sort by path length & name so the cleanest/original copy is kept by default
            paths.sort_by(|a, b| {
                a.to_string_lossy()
                    .len()
                    .cmp(&b.to_string_lossy().len())
                    .then_with(|| a.cmp(b))
            });
            let files: Vec<DuplicateFile> = paths
                .into_iter()
                .enumerate()
                .map(|(idx, p)| {
                    let modified = fs::metadata(&p)
                        .and_then(|m| m.modified())
                        .ok()
                        .map(|t| DateTime::<Utc>::from(t).to_rfc3339())
                        .unwrap_or_default();
                    DuplicateFile {
                        name: p
                            .file_name()
                            .map(|n| n.to_string_lossy().to_string())
                            .unwrap_or_default(),
                        folder: p
                            .parent()
                            .map(|par| par.to_string_lossy().to_string())
                            .unwrap_or_default(),
                        path: p.to_string_lossy().to_string(),
                        modified,
                        keep_recommended: idx == 0,
                    }
                })
                .collect();
            let wasted_bytes = size_bytes.saturating_mul((files.len().saturating_sub(1)) as u64);
            DuplicateGroup {
                hash,
                size_bytes,
                wasted_bytes,
                files,
            }
        })
        .collect();

    groups.sort_by(|a, b| b.wasted_bytes.cmp(&a.wasted_bytes));
    let total_wasted_bytes: u64 = groups.iter().map(|g| g.wasted_bytes).sum();
    let total_duplicate_files: usize = groups
        .iter()
        .map(|g| g.files.len().saturating_sub(1))
        .sum();

    Ok(DuplicateScanResult {
        scanned_folders: target_dirs
            .iter()
            .map(|p| p.to_string_lossy().to_string())
            .collect(),
        groups,
        total_wasted_bytes,
        total_duplicate_files,
        duration_ms: start.elapsed().as_millis() as u64,
    })
}

#[cfg(windows)]
pub(crate) fn send_file_to_recycle_bin(path: &Path) -> Result<(), String> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::{
        SHFileOperationW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT, FO_DELETE,
        SHFILEOPSTRUCTW,
    };

    // Double-null-terminated UTF-16 path required by SHFileOperationW
    let mut wide: Vec<u16> = OsStr::new(path).encode_wide().collect();
    wide.push(0);
    wide.push(0);

    let mut op = SHFILEOPSTRUCTW {
        hwnd: Default::default(),
        wFunc: FO_DELETE,
        pFrom: PCWSTR(wide.as_ptr()),
        pTo: PCWSTR::null(),
        fFlags: (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI).0 as u16,
        fAnyOperationsAborted: Default::default(),
        hNameMappings: std::ptr::null_mut(),
        lpszProgressTitle: PCWSTR::null(),
    };

    let code = unsafe { SHFileOperationW(&mut op) };
    if code == 0 {
        Ok(())
    } else {
        Err(format!("SHFileOperationW falló con código {code}"))
    }
}

#[cfg(not(windows))]
pub(crate) fn send_file_to_recycle_bin(path: &Path) -> Result<(), String> {
    if path.is_dir() {
        fs::remove_dir_all(path).map_err(|e| e.to_string())
    } else {
        fs::remove_file(path).map_err(|e| e.to_string())
    }
}

/// Safely deletes selected duplicate files (sending to Windows Recycle Bin by default).
pub fn delete_duplicate_files(paths: Vec<String>, permanent: bool) -> DuplicateDeleteResult {
    let mut deleted_count = 0usize;
    let mut freed_bytes = 0u64;
    let mut failed_paths = Vec::new();

    for raw in paths {
        let p = PathBuf::from(&raw);
        if is_protected_system_folder(&p) || !p.is_file() {
            failed_paths.push(raw);
            continue;
        }
        let sz = fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
        let res = if permanent {
            fs::remove_file(&p).map_err(|e| e.to_string())
        } else {
            send_file_to_recycle_bin(&p)
        };
        if res.is_ok() {
            deleted_count += 1;
            freed_bytes = freed_bytes.saturating_add(sz);
        } else {
            failed_paths.push(raw);
        }
    }

    DuplicateDeleteResult {
        deleted_count,
        freed_bytes,
        sent_to_recycle_bin: !permanent,
        failed_paths,
    }
}
