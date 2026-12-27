use crate::core::icons::{extract_icon_for_file_or_ext_ctx, IconCacheCtx};
use crate::models::{
    DirectoryListing, DriveInfo, FileEntry, FileSidebarData, FileTransferProgress, PasteResult,
    QuickAccessPlace,
};
use crate::state::AppState;
use chrono::{DateTime, Utc};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use sysinfo::Disks;
use tauri::{AppHandle, Emitter, WebviewUrl, WebviewWindowBuilder};
use uuid::Uuid;

pub const RECYCLE_BIN_URI: &str = "kerno://recycle-bin";

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for b in input.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

/// Opens a new independent multi-window Tauri v2 File Explorer (`kerno-files-<uuid>`).
pub fn open_file_explorer_window(
    app: &AppHandle,
    state: &AppState,
    initial_path: Option<String>,
) -> Result<String, String> {
    let label = format!("kerno-files-{}", Uuid::new_v4().simple());
    let url_str = match initial_path.as_deref() {
        Some(p) if !p.trim().is_empty() => {
            format!("index.html?window=files&path={}", percent_encode(p.trim()))
        }
        _ => "index.html?window=files".to_string(),
    };

    let is_dark = state
        .config
        .lock()
        .map(|c| c.appearance.theme != "light")
        .unwrap_or(true);

    let win = WebviewWindowBuilder::new(app, &label, WebviewUrl::App(url_str.into()))
        .title("Kerno — Explorador de Archivos")
        .inner_size(1140.0, 720.0)
        .min_inner_size(760.0, 500.0)
        .decorations(false)
        .resizable(true)
        .center()
        .build()
        .map_err(|e| format!("No se pudo abrir nueva ventana del Explorador: {e}"))?;

    crate::core::shell::apply_windows11_mica(&win);
    crate::core::shell::apply_window_theme(&win, is_dark);

    Ok(label)
}

#[cfg(windows)]
fn classify_drive_type(mount_point: &str) -> String {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::GetDriveTypeW;

    let wide: Vec<u16> = OsStr::new(mount_point)
        .encode_wide()
        .chain(Some(0))
        .collect();
    let kind = unsafe { GetDriveTypeW(PCWSTR(wide.as_ptr())) };
    match kind {
        2 => "removable".to_string(), // DRIVE_REMOVABLE
        4 => "network".to_string(),   // DRIVE_REMOTE
        _ => "fixed".to_string(),
    }
}

#[cfg(not(windows))]
fn classify_drive_type(_mount_point: &str) -> String {
    "fixed".to_string()
}

#[cfg(windows)]
fn query_recycle_bin_count() -> usize {
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::{SHQueryRecycleBinW, SHQUERYRBINFO};
    unsafe {
        let mut info = SHQUERYRBINFO {
            cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32,
            ..Default::default()
        };
        if SHQueryRecycleBinW(PCWSTR::null(), &mut info).is_ok() {
            info.i64NumItems.max(0) as usize
        } else {
            0
        }
    }
}

#[cfg(not(windows))]
fn query_recycle_bin_count() -> usize {
    0
}

pub fn get_file_sidebar() -> FileSidebarData {
    let mut quick_access = Vec::new();
    let places: [(&str, &str, &str, Option<PathBuf>); 4] = [
        ("desktop", "Escritorio", "desktop", dirs::desktop_dir()),
        ("downloads", "Descargas", "downloads", dirs::download_dir()),
        ("documents", "Documentos", "documents", dirs::document_dir()),
        ("pictures", "Imágenes", "pictures", dirs::picture_dir()),
    ];
    for (id, label, icon, opt_path) in places {
        if let Some(p) = opt_path {
            if p.exists() {
                quick_access.push(QuickAccessPlace {
                    id: id.to_string(),
                    label: label.to_string(),
                    path: p.to_string_lossy().to_string(),
                    icon: icon.to_string(),
                });
            }
        }
    }

    let disks = Disks::new_with_refreshed_list();
    let mut drives: Vec<DriveInfo> = disks
        .iter()
        .map(|d| {
            let mount = d.mount_point().to_string_lossy().to_string();
            let raw_name = d.name().to_string_lossy().trim().to_string();
            let drive_type = classify_drive_type(&mount);
            let is_removable = drive_type == "removable";
            let display_name = if raw_name.is_empty() {
                if is_removable {
                    format!("USB ({})", mount.trim_end_matches('\\'))
                } else {
                    format!("Disco local ({})", mount.trim_end_matches('\\'))
                }
            } else {
                format!("{raw_name} ({})", mount.trim_end_matches('\\'))
            };
            DriveInfo {
                name: display_name,
                mount_point: mount,
                drive_type,
                total_bytes: d.total_space(),
                free_bytes: d.available_space(),
                is_removable,
            }
        })
        .collect();

    drives.sort_by(|a, b| a.mount_point.cmp(&b.mount_point));

    FileSidebarData {
        quick_access,
        drives,
        recycle_bin_count: query_recycle_bin_count(),
    }
}

#[cfg(windows)]
pub fn eject_removable_drive(mount_point: &str) -> Result<String, String> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{CloseHandle, GENERIC_READ, GENERIC_WRITE};
    use windows::Win32::Storage::FileSystem::{
        CreateFileW, FILE_FLAGS_AND_ATTRIBUTES, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
    };
    use windows::Win32::System::Ioctl::{
        FSCTL_DISMOUNT_VOLUME, FSCTL_LOCK_VOLUME, IOCTL_STORAGE_EJECT_MEDIA,
    };
    use windows::Win32::System::IO::DeviceIoControl;

    let letter = mount_point
        .chars()
        .next()
        .ok_or_else(|| "Unidad no válida.".to_string())?;
    let device_path = format!(r"\\.\{letter}:");
    let wide: Vec<u16> = OsStr::new(&device_path)
        .encode_wide()
        .chain(Some(0))
        .collect();

    unsafe {
        let handle = CreateFileW(
            PCWSTR(wide.as_ptr()),
            (GENERIC_READ | GENERIC_WRITE).0,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            None,
            OPEN_EXISTING,
            FILE_FLAGS_AND_ATTRIBUTES(0),
            None,
        )
        .map_err(|e| format!("No se pudo abrir la unidad {letter}: ({e})."))?;

        let mut bytes_ret = 0u32;
        let locked = DeviceIoControl(
            handle,
            FSCTL_LOCK_VOLUME,
            None,
            0,
            None,
            0,
            Some(&mut bytes_ret),
            None,
        )
        .is_ok();
        if !locked {
            let _ = CloseHandle(handle);
            return Err(format!(
                "La unidad {letter}: está en uso por otro programa. Cierra sus archivos e intenta de nuevo."
            ));
        }

        let _ = DeviceIoControl(
            handle,
            FSCTL_DISMOUNT_VOLUME,
            None,
            0,
            None,
            0,
            Some(&mut bytes_ret),
            None,
        );
        let ejected = DeviceIoControl(
            handle,
            IOCTL_STORAGE_EJECT_MEDIA,
            None,
            0,
            None,
            0,
            Some(&mut bytes_ret),
            None,
        )
        .is_ok();
        let _ = CloseHandle(handle);

        if ejected {
            Ok(format!("Es seguro extraer la unidad {letter}:."))
        } else {
            Ok(format!("Unidad {letter}: desmontada. Ya puedes retirarla con seguridad."))
        }
    }
}

#[cfg(not(windows))]
pub fn eject_removable_drive(mount_point: &str) -> Result<String, String> {
    Ok(format!("Unidad {mount_point} expulsada con seguridad."))
}

fn system_time_to_iso(t: std::io::Result<std::time::SystemTime>) -> Option<String> {
    let st = t.ok()?;
    let dt: DateTime<Utc> = st.into();
    Some(dt.to_rfc3339())
}

#[cfg(windows)]
fn is_hidden_entry(path: &Path, meta: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
    let _ = path;
    (meta.file_attributes() & FILE_ATTRIBUTE_HIDDEN) != 0
}

#[cfg(not(windows))]
fn is_hidden_entry(path: &Path, _meta: &fs::Metadata) -> bool {
    path.file_name()
        .and_then(|n| n.to_str())
        .map(|n| n.starts_with('.'))
        .unwrap_or(false)
}

#[cfg(windows)]
fn list_recycle_bin_entries() -> Vec<FileEntry> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let script = r#"
$sh = New-Object -ComObject Shell.Application
$rb = $sh.NameSpace(10)
$items = @()
foreach ($it in $rb.Items()) {
  $orig = $rb.GetDetailsOf($it, 1)
  $items += [PSCustomObject]@{
    name = $it.Name
    path = $it.Path
    isDir = $it.IsFolder
    size = [int64]$it.Size
    orig = $orig
  }
}
$items | ConvertTo-Json -Compress
"#;
    let Ok(out) = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    else {
        return Vec::new();
    };
    let raw = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if raw.is_empty() {
        return Vec::new();
    }
    let parsed: Option<Vec<serde_json::Value>> = if raw.starts_with('[') {
        serde_json::from_str(&raw).ok()
    } else {
        serde_json::from_str::<serde_json::Value>(&raw)
            .ok()
            .map(|v| vec![v])
    };
    let mut entries = Vec::new();
    if let Some(list) = parsed {
        for item in list {
            let name = item.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let path = item.get("path").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let is_dir = item.get("isDir").and_then(|v| v.as_bool()).unwrap_or(false);
            let size_bytes = item.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
            let orig = item.get("orig").and_then(|v| v.as_str()).map(|s| s.to_string());
            let ext = if is_dir {
                None
            } else {
                Path::new(&name)
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|s| s.to_lowercase())
            };
            if !name.is_empty() {
                entries.push(FileEntry {
                    name,
                    path,
                    is_dir,
                    size_bytes,
                    modified: None,
                    extension: ext,
                    hidden: false,
                    icon_data_url: None,
                    original_location: orig,
                });
            }
        }
    }
    entries
}

#[cfg(not(windows))]
fn list_recycle_bin_entries() -> Vec<FileEntry> {
    Vec::new()
}

pub fn list_directory(
    icon_ctx: &IconCacheCtx,
    path: &str,
    show_hidden: bool,
) -> Result<DirectoryListing, String> {
    let trimmed = path.trim();
    if trimmed == RECYCLE_BIN_URI {
        let mut entries = list_recycle_bin_entries();
        for e in &mut entries {
            e.icon_data_url = extract_icon_for_file_or_ext_ctx(icon_ctx, &e.name, e.is_dir, 48);
        }
        let total_items = entries.len();
        return Ok(DirectoryListing {
            path: RECYCLE_BIN_URI.to_string(),
            parent_path: None,
            entries,
            total_items,
            is_recycle_bin: true,
        });
    }

    let dir_path = if trimmed.is_empty() {
        dirs::home_dir().unwrap_or_else(|| PathBuf::from(r"C:\"))
    } else {
        PathBuf::from(trimmed)
    };

    if !dir_path.exists() {
        return Err(format!("La ruta «{}» no existe.", dir_path.to_string_lossy()));
    }
    if !dir_path.is_dir() {
        return Err("La ruta seleccionada no es una carpeta.".to_string());
    }

    let parent_path = dir_path
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .filter(|p| !p.is_empty() && p != &dir_path.to_string_lossy().to_string());

    let read = fs::read_dir(&dir_path)
        .map_err(|e| format!("No se pudo leer la carpeta ({e})."))?;

    let mut entries = Vec::new();
    for item in read.flatten() {
        let entry_path = item.path();
        let name = item.file_name().to_string_lossy().to_string();
        let Ok(meta) = item.metadata() else {
            continue;
        };
        let hidden = is_hidden_entry(&entry_path, &meta);
        if hidden && !show_hidden {
            continue;
        }
        let is_dir = meta.is_dir();
        let path_str = entry_path.to_string_lossy().to_string();
        let extension = if is_dir {
            None
        } else {
            entry_path
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_lowercase())
        };
        let icon_data_url = extract_icon_for_file_or_ext_ctx(icon_ctx, &path_str, is_dir, 48);

        entries.push(FileEntry {
            name,
            path: path_str,
            is_dir,
            size_bytes: if is_dir { 0 } else { meta.len() },
            modified: system_time_to_iso(meta.modified()),
            extension,
            hidden,
            icon_data_url,
            original_location: None,
        });
    }

    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    let total_items = entries.len();
    Ok(DirectoryListing {
        path: dir_path.to_string_lossy().to_string(),
        parent_path,
        entries,
        total_items,
        is_recycle_bin: false,
    })
}

fn validate_entry_name(name: &str) -> Result<String, String> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err("El nombre no puede estar vacío.".to_string());
    }
    if clean.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|']) {
        return Err("El nombre contiene caracteres no permitidos en Windows (/ \\ : * ? \" < > |).".to_string());
    }
    Ok(clean.to_string())
}

pub fn create_folder(parent: &str, name: &str) -> Result<String, String> {
    let clean_name = validate_entry_name(name)?;
    let target = Path::new(parent).join(&clean_name);
    if target.exists() {
        return Err(format!("Ya existe «{clean_name}» en esta carpeta."));
    }
    fs::create_dir(&target).map_err(|e| format!("No se pudo crear la carpeta: {e}"))?;
    Ok(target.to_string_lossy().to_string())
}

pub fn create_file(parent: &str, name: &str) -> Result<String, String> {
    let clean_name = validate_entry_name(name)?;
    let target = Path::new(parent).join(&clean_name);
    if target.exists() {
        return Err(format!("Ya existe «{clean_name}» en esta carpeta."));
    }
    File::create(&target).map_err(|e| format!("No se pudo crear el archivo: {e}"))?;
    Ok(target.to_string_lossy().to_string())
}

pub fn rename_path(path: &str, new_name: &str) -> Result<String, String> {
    let clean_name = validate_entry_name(new_name)?;
    let src = Path::new(path);
    if !src.exists() {
        return Err("El elemento original no existe.".to_string());
    }
    let parent = src
        .parent()
        .ok_or_else(|| "No se puede renombrar una unidad raíz.".to_string())?;
    let dest = parent.join(&clean_name);
    if dest.exists() && dest != src {
        return Err(format!("Ya existe un elemento llamado «{clean_name}»."));
    }
    fs::rename(src, &dest).map_err(|e| format!("No se pudo renombrar: {e}"))?;
    Ok(dest.to_string_lossy().to_string())
}

pub fn check_paste_conflicts(sources: &[String], dest_dir: &str) -> Vec<String> {
    let dest = Path::new(dest_dir);
    let mut conflicts = Vec::new();
    for src_raw in sources {
        let src = Path::new(src_raw);
        if let Some(name) = src.file_name() {
            if dest.join(name).exists() {
                conflicts.push(name.to_string_lossy().to_string());
            }
        }
    }
    conflicts
}

fn unique_dest_path(dest: &Path) -> PathBuf {
    if !dest.exists() {
        return dest.to_path_buf();
    }
    let parent = dest.parent().unwrap_or_else(|| Path::new("."));
    let is_dir = dest.is_dir();
    let stem = if is_dir {
        dest.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("Elemento")
            .to_string()
    } else {
        dest.file_stem()
            .and_then(|n| n.to_str())
            .unwrap_or("Archivo")
            .to_string()
    };
    let ext = if is_dir {
        None
    } else {
        dest.extension().and_then(|e| e.to_str())
    };

    for idx in 1..10_000 {
        let candidate_name = match ext {
            Some(e) if !e.is_empty() => format!("{stem} ({idx}).{e}"),
            _ => format!("{stem} ({idx})"),
        };
        let candidate = parent.join(candidate_name);
        if !candidate.exists() {
            return candidate;
        }
    }
    dest.to_path_buf()
}

fn compute_total_bytes(path: &Path) -> u64 {
    if path.is_file() {
        return fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    }
    let mut sum = 0u64;
    if let Ok(rd) = fs::read_dir(path) {
        for e in rd.flatten() {
            sum += compute_total_bytes(&e.path());
        }
    }
    sum
}

#[allow(clippy::too_many_arguments)]
fn copy_file_chunked(
    app: &AppHandle,
    op_id: &str,
    op: &str,
    src: &Path,
    dest: &Path,
    bytes_done: &mut u64,
    total_bytes: u64,
    completed_items: usize,
    total_items: usize,
    last_emit: &mut Instant,
) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut reader = File::open(src).map_err(|e| e.to_string())?;
    let mut writer = File::create(dest).map_err(|e| e.to_string())?;
    let mut buf = vec![0u8; 512 * 1024];
    let fname = src
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Archivo")
        .to_string();

    loop {
        let n = reader.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        writer.write_all(&buf[..n]).map_err(|e| e.to_string())?;
        *bytes_done += n as u64;
        if last_emit.elapsed() >= Duration::from_millis(80) {
            let _ = app.emit(
                "kerno-file-progress",
                FileTransferProgress {
                    operation_id: op_id.to_string(),
                    op: op.to_string(),
                    current_item: fname.clone(),
                    completed_items,
                    total_items,
                    bytes_done: *bytes_done,
                    total_bytes,
                    done: false,
                },
            );
            *last_emit = Instant::now();
        }
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn copy_recursive_chunked(
    app: &AppHandle,
    op_id: &str,
    op: &str,
    src: &Path,
    dest: &Path,
    bytes_done: &mut u64,
    total_bytes: u64,
    completed_items: usize,
    total_items: usize,
    last_emit: &mut Instant,
) -> Result<(), String> {
    if src.is_dir() {
        fs::create_dir_all(dest).map_err(|e| e.to_string())?;
        for entry in fs::read_dir(src).map_err(|e| e.to_string())?.flatten() {
            let child_src = entry.path();
            let child_dest = dest.join(entry.file_name());
            copy_recursive_chunked(
                app,
                op_id,
                op,
                &child_src,
                &child_dest,
                bytes_done,
                total_bytes,
                completed_items,
                total_items,
                last_emit,
            )?;
        }
        Ok(())
    } else {
        copy_file_chunked(
            app,
            op_id,
            op,
            src,
            dest,
            bytes_done,
            total_bytes,
            completed_items,
            total_items,
            last_emit,
        )
    }
}

pub fn paste_files(
    app: &AppHandle,
    sources: Vec<String>,
    dest_dir: &str,
    cut: bool,
    conflict_policy: &str,
) -> PasteResult {
    let dest_root = Path::new(dest_dir);
    let op_id = Uuid::new_v4().simple().to_string();
    let op_name = if cut { "move" } else { "copy" };
    let total_items = sources.len();
    let total_bytes: u64 = sources
        .iter()
        .map(|s| compute_total_bytes(Path::new(s)))
        .sum();

    let mut bytes_done = 0u64;
    let mut completed = 0usize;
    let mut copied_or_moved = 0usize;
    let mut skipped = 0usize;
    let mut errors = Vec::new();
    let mut last_emit = Instant::now();

    for raw_src in sources {
        let src = Path::new(&raw_src);
        let Some(name) = src.file_name() else {
            errors.push(format!("Ruta de origen no válida: {raw_src}"));
            continue;
        };

        // Guard against pasting a folder inside itself
        if src.is_dir() && dest_root.starts_with(src) {
            errors.push(format!(
                "No se puede pegar «{}» dentro de sí misma.",
                name.to_string_lossy()
            ));
            continue;
        }

        let mut target = dest_root.join(name);
        if target.exists() {
            match conflict_policy {
                "skip" => {
                    skipped += 1;
                    completed += 1;
                    continue;
                }
                "overwrite" => {
                    if target.is_file() && src.is_file() {
                        let _ = fs::remove_file(&target);
                    }
                }
                _ => {
                    target = unique_dest_path(&target);
                }
            }
        }

        let op_res = if cut {
            match fs::rename(src, &target) {
                Ok(_) => {
                    bytes_done += compute_total_bytes(&target);
                    Ok(())
                }
                Err(_) => {
                    // Cross-volume move fallback: copy then delete source
                    let r = copy_recursive_chunked(
                        app,
                        &op_id,
                        op_name,
                        src,
                        &target,
                        &mut bytes_done,
                        total_bytes,
                        completed,
                        total_items,
                        &mut last_emit,
                    );
                    if r.is_ok() {
                        if src.is_dir() {
                            let _ = fs::remove_dir_all(src);
                        } else {
                            let _ = fs::remove_file(src);
                        }
                    }
                    r
                }
            }
        } else {
            copy_recursive_chunked(
                app,
                &op_id,
                op_name,
                src,
                &target,
                &mut bytes_done,
                total_bytes,
                completed,
                total_items,
                &mut last_emit,
            )
        };

        completed += 1;
        match op_res {
            Ok(_) => copied_or_moved += 1,
            Err(e) => errors.push(format!("{}: {e}", name.to_string_lossy())),
        }
    }

    let _ = app.emit(
        "kerno-file-progress",
        FileTransferProgress {
            operation_id: op_id,
            op: op_name.to_string(),
            current_item: String::new(),
            completed_items: completed,
            total_items,
            bytes_done: total_bytes.max(bytes_done),
            total_bytes,
            done: true,
        },
    );

    PasteResult {
        copied_or_moved,
        skipped,
        errors,
    }
}

pub fn delete_paths_to_trash(paths: Vec<String>, permanent: bool) -> Result<usize, String> {
    let mut removed = 0usize;
    let mut first_err: Option<String> = None;

    for raw in paths {
        let p = Path::new(&raw);
        if !p.exists() {
            continue;
        }
        let res = if permanent {
            if p.is_dir() {
                fs::remove_dir_all(p).map_err(|e| e.to_string())
            } else {
                fs::remove_file(p).map_err(|e| e.to_string())
            }
        } else {
            crate::core::storage::send_file_to_recycle_bin(p)
        };
        match res {
            Ok(_) => removed += 1,
            Err(e) => {
                if first_err.is_none() {
                    first_err = Some(e);
                }
            }
        }
    }

    if removed == 0 {
        if let Some(err) = first_err {
            return Err(err);
        }
    }
    Ok(removed)
}

#[cfg(windows)]
pub fn empty_recycle_bin() -> Result<(), String> {
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::{
        SHEmptyRecycleBinW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI, SHERB_NOSOUND,
    };
    unsafe {
        SHEmptyRecycleBinW(
            None,
            PCWSTR::null(),
            SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND,
        )
        .map_err(|e| format!("No se pudo vaciar la Papelera de reciclaje: {e}"))
    }
}

#[cfg(not(windows))]
pub fn empty_recycle_bin() -> Result<(), String> {
    Ok(())
}

pub fn open_path_default(path: &str) -> Result<(), String> {
    crate::core::desktop::open_with_shell_execute(path)
}

#[cfg(windows)]
pub fn open_terminal_at(path: &str) -> Result<(), String> {
    use std::process::Command;
    // Try Windows Terminal first (visible interactive window)
    if Command::new("wt.exe").args(["-d", path]).spawn().is_ok() {
        return Ok(());
    }
    // Fallback to PowerShell interactive window
    let escaped = path.replace('\'', "''");
    Command::new("powershell.exe")
        .args([
            "-NoExit",
            "-Command",
            &format!("Set-Location -LiteralPath '{escaped}'"),
        ])
        .spawn()
        .map_err(|e| format!("No se pudo abrir la terminal: {e}"))?;
    Ok(())
}

#[cfg(not(windows))]
pub fn open_terminal_at(_path: &str) -> Result<(), String> {
    Ok(())
}
