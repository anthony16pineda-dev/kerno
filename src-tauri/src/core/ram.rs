use crate::models::{
    RamOverview, RamProcessInfo, RamPurgeResult, ServiceActionResult, ServiceItem, StartupItem,
};
use crate::state::AppState;
use sysinfo::System;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
use crate::core::shell::CREATE_NO_WINDOW;

struct ServiceCatalogEntry {
    name: &'static str,
    display_name: &'static str,
    description: &'static str,
    category: &'static str,
}

/// Curated allowlist of Windows 11 services that are safe to pause temporarily and restore cleanly.
const OPTIONAL_SERVICES: &[ServiceCatalogEntry] = &[
    ServiceCatalogEntry {
        name: "SysMain",
        display_name: "SysMain (Superfetch)",
        description: "Precarga apps en RAM. Pausarlo libera memoria en caché y reduce uso de disco en juegos/apps pesadas.",
        category: "Rendimiento",
    },
    ServiceCatalogEntry {
        name: "Spooler",
        display_name: "Cola de impresión",
        description: "Solo necesario al imprimir documentos o guardar con impresoras virtuales.",
        category: "Periféricos",
    },
    ServiceCatalogEntry {
        name: "WSearch",
        display_name: "Windows Search (Indexación)",
        description: "Indexa archivos en segundo plano. Pausarlo reduce lecturas de SSD y uso de RAM/CPU.",
        category: "Almacenamiento",
    },
    ServiceCatalogEntry {
        name: "XblAuthManager",
        display_name: "Administrador de autenticación Xbox Live",
        description: "Autenticación para juegos de Xbox/Microsoft Store. Pausar si no usas juegos Xbox.",
        category: "Xbox",
    },
    ServiceCatalogEntry {
        name: "XblGameSave",
        display_name: "Partidas guardadas de Xbox Live",
        description: "Sincronización en la nube de partidas de Xbox.",
        category: "Xbox",
    },
    ServiceCatalogEntry {
        name: "XboxGipSvc",
        display_name: "Servicio de gestión de accesorios Xbox",
        description: "Soporte en segundo plano para accesorios inalámbricos Xbox.",
        category: "Xbox",
    },
    ServiceCatalogEntry {
        name: "XboxNetApiSvc",
        display_name: "Servicio de red de Xbox Live",
        description: "Funciones multijugador y red de la app de Xbox.",
        category: "Xbox",
    },
    ServiceCatalogEntry {
        name: "DiagTrack",
        display_name: "Experiencias del usuario y telemetría",
        description: "Recopilación de diagnóstico y telemetría de Windows en segundo plano.",
        category: "Telemetría",
    },
    ServiceCatalogEntry {
        name: "WerSvc",
        display_name: "Informe de errores de Windows",
        description: "Envía volcados e informes cuando una aplicación se cierra inesperadamente.",
        category: "Telemetría",
    },
    ServiceCatalogEntry {
        name: "MapsBroker",
        display_name: "Administrador de mapas descargados",
        description: "Actualiza mapas sin conexión en segundo plano.",
        category: "Segundo plano",
    },
    ServiceCatalogEntry {
        name: "edgeupdate",
        display_name: "Actualizador de Microsoft Edge",
        description: "Comprueba actualizaciones de Edge en segundo plano.",
        category: "Actualizadores",
    },
    ServiceCatalogEntry {
        name: "gupdate",
        display_name: "Google Update Service",
        description: "Comprueba actualizaciones de Chrome/Google en segundo plano.",
        category: "Actualizadores",
    },
];

pub fn get_ram_overview(state: &AppState) -> RamOverview {
    let mut sys = System::new_all();
    sys.refresh_memory();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);

    let total_mb = sys.total_memory() / (1024 * 1024);
    let available_mb = sys.available_memory() / (1024 * 1024);
    let free_mb = sys.free_memory() / (1024 * 1024);
    let used_mb = total_mb.saturating_sub(available_mb);
    let standby_estimate_mb = available_mb.saturating_sub(free_mb);
    let percent_used = if total_mb > 0 {
        (used_mb as f32 / total_mb as f32) * 100.0
    } else {
        0.0
    };

    let mut procs: Vec<RamProcessInfo> = sys
        .processes()
        .iter()
        .map(|(pid, p)| RamProcessInfo {
            pid: pid.as_u32(),
            name: p.name().to_string_lossy().to_string(),
            memory_mb: p.memory() / (1024 * 1024),
        })
        .filter(|p| p.memory_mb > 0)
        .collect();
    procs.sort_by(|a, b| b.memory_mb.cmp(&a.memory_mb));
    procs.truncate(12);

    let paused_services_count = state
        .config
        .lock()
        .map(|c| c.paused_services_by_kerno.len())
        .unwrap_or(0);

    RamOverview {
        total_mb,
        used_mb,
        available_mb,
        standby_estimate_mb,
        percent_used,
        top_processes: procs,
        paused_services_count,
        is_elevated: crate::core::shell::is_process_elevated(),
    }
}

#[cfg(windows)]
fn enable_privilege(priv_name: &str) -> bool {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{CloseHandle, HANDLE, LUID};
    use windows::Win32::Security::{
        AdjustTokenPrivileges, LookupPrivilegeValueW, LUID_AND_ATTRIBUTES, SE_PRIVILEGE_ENABLED,
        TOKEN_ADJUST_PRIVILEGES, TOKEN_PRIVILEGES, TOKEN_QUERY,
    };
    use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    let wide: Vec<u16> = OsStr::new(priv_name)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(
            GetCurrentProcess(),
            TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY,
            &mut token,
        )
        .is_err()
        {
            return false;
        }
        let mut luid = LUID::default();
        let ok = LookupPrivilegeValueW(None, PCWSTR(wide.as_ptr()), &mut luid).is_ok();
        if ok {
            let tp = TOKEN_PRIVILEGES {
                PrivilegeCount: 1,
                Privileges: [LUID_AND_ATTRIBUTES {
                    Luid: luid,
                    Attributes: SE_PRIVILEGE_ENABLED,
                }],
            };
            let _ = AdjustTokenPrivileges(token, false, Some(&tp), 0, None, None);
        }
        let _ = CloseHandle(token);
        ok
    }
}

#[cfg(windows)]
fn query_used_ram_mb() -> u64 {
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    unsafe {
        let mut status = MEMORYSTATUSEX {
            dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
            ..Default::default()
        };
        if GlobalMemoryStatusEx(&mut status).is_ok() {
            let used = status.ullTotalPhys.saturating_sub(status.ullAvailPhys);
            return used / (1024 * 1024);
        }
    }
    let mut sys = System::new();
    sys.refresh_memory();
    sys.total_memory().saturating_sub(sys.available_memory()) / (1024 * 1024)
}

#[cfg(windows)]
fn purge_standby_list_native() -> bool {
    use windows::core::{s, w};
    use windows::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};

    type NtSetSystemInformationFn =
        unsafe extern "system" fn(i32, *mut std::ffi::c_void, u32) -> i32;

    if !enable_privilege("SeProfileSingleProcessPrivilege") {
        return false;
    }

    unsafe {
        let Ok(ntdll) = GetModuleHandleW(w!("ntdll.dll")) else {
            return false;
        };
        let Some(proc_addr) = GetProcAddress(ntdll, s!("NtSetSystemInformation")) else {
            return false;
        };
        let nt_set: NtSetSystemInformationFn = std::mem::transmute(proc_addr);

        const SYSTEM_MEMORY_LIST_INFORMATION: i32 = 80;
        const MEMORY_EMPTY_WORKING_SETS: i32 = 2;
        const MEMORY_FLUSH_MODIFIED_LIST: i32 = 3;
        const MEMORY_PURGE_STANDBY_LIST: i32 = 4;

        let mut cmd_ws = MEMORY_EMPTY_WORKING_SETS;
        let _ = nt_set(
            SYSTEM_MEMORY_LIST_INFORMATION,
            &mut cmd_ws as *mut _ as *mut std::ffi::c_void,
            std::mem::size_of::<i32>() as u32,
        );

        let mut cmd_mod = MEMORY_FLUSH_MODIFIED_LIST;
        let _ = nt_set(
            SYSTEM_MEMORY_LIST_INFORMATION,
            &mut cmd_mod as *mut _ as *mut std::ffi::c_void,
            std::mem::size_of::<i32>() as u32,
        );

        let mut cmd_standby = MEMORY_PURGE_STANDBY_LIST;
        let status = nt_set(
            SYSTEM_MEMORY_LIST_INFORMATION,
            &mut cmd_standby as *mut _ as *mut std::ffi::c_void,
            std::mem::size_of::<i32>() as u32,
        );

        status == 0
    }
}

/// Deep, safe RAM optimization: trims Working Sets of non-critical processes and purges the Windows Standby List.
#[cfg(windows)]
pub fn purge_ram_deep() -> Result<RamPurgeResult, String> {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows::Win32::System::ProcessStatus::EmptyWorkingSet;
    use windows::Win32::System::Threading::{
        OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA,
    };

    let before_used_mb = query_used_ram_mb();
    let elevated = crate::core::shell::is_process_elevated();
    let _ = enable_privilege("SeDebugPrivilege");

    let protected = [
        "system",
        "registry",
        "smss.exe",
        "csrss.exe",
        "wininit.exe",
        "services.exe",
        "lsass.exe",
        "dwm.exe",
        "memory compression",
        "kerno.exe",
    ];

    let own_pid = std::process::id();
    let mut trimmed = 0usize;

    unsafe {
        if let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) {
            let mut pe = PROCESSENTRY32W {
                dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
                ..Default::default()
            };
            if Process32FirstW(snap, &mut pe).is_ok() {
                loop {
                    let pid = pe.th32ProcessID;
                    if pid > 4 && pid != own_pid {
                        let nul_pos = pe
                            .szExeFile
                            .iter()
                            .position(|&c| c == 0)
                            .unwrap_or(pe.szExeFile.len());
                        let name = OsString::from_wide(&pe.szExeFile[..nul_pos])
                            .to_string_lossy()
                            .to_lowercase();

                        if !protected.iter().any(|&p| name == p) {
                            if let Ok(handle) = OpenProcess(
                                PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_QUOTA,
                                false,
                                pid,
                            ) {
                                if EmptyWorkingSet(handle).is_ok() {
                                    trimmed += 1;
                                }
                                let _ = CloseHandle(handle);
                            }
                        }
                    }
                    if Process32NextW(snap, &mut pe).is_err() {
                        break;
                    }
                }
            }
            let _ = CloseHandle(snap);
        }
    }

    let standby_purged = if elevated {
        purge_standby_list_native()
    } else {
        false
    };

    std::thread::sleep(std::time::Duration::from_millis(180));
    let after_used_mb = query_used_ram_mb();
    let freed_mb = before_used_mb.saturating_sub(after_used_mb);

    let message = if standby_purged {
        format!(
            "RAM optimizada: {freed_mb} MB liberados, {trimmed} procesos recortados y Standby List purgada."
        )
    } else if elevated {
        format!("Working Sets recortados en {trimmed} procesos ({freed_mb} MB liberados).")
    } else {
        format!(
            "Recorte parcial completado ({trimmed} procesos, {freed_mb} MB). Instala la tarea elevada para purgar también la Standby List."
        )
    };

    Ok(RamPurgeResult {
        before_used_mb,
        after_used_mb,
        freed_mb,
        processes_trimmed: trimmed,
        standby_purged,
        elevated_used: elevated,
        message,
    })
}

#[cfg(not(windows))]
pub fn purge_ram_deep() -> Result<RamPurgeResult, String> {
    let mut sys = System::new();
    sys.refresh_memory();
    let used = sys.total_memory().saturating_sub(sys.available_memory()) / (1024 * 1024);
    Ok(RamPurgeResult {
        before_used_mb: used,
        after_used_mb: used,
        freed_mb: 0,
        processes_trimmed: 0,
        standby_purged: false,
        elevated_used: false,
        message: "La purga nativa de Working Sets y Standby List requiere Windows 11.".to_string(),
    })
}

/// Lists Windows startup items from HKCU/HKLM Run and inspects native StartupApproved\Run status.
#[cfg(windows)]
pub fn list_startup_items() -> Vec<StartupItem> {
    use std::process::Command;

    let script = r#"
$items = @()
$hives = @(
  @{ Root = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; Approved = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'; Loc = 'HKCU' },
  @{ Root = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'; Approved = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'; Loc = 'HKLM' }
)
foreach ($h in $hives) {
  if (Test-Path $h.Root) {
    $props = Get-ItemProperty $h.Root
    $approvedProps = if (Test-Path $h.Approved) { Get-ItemProperty $h.Approved } else { $null }
    foreach ($p in $props.PSObject.Properties) {
      if ($p.Name -notlike 'PS*') {
        $enabled = $true
        if ($approvedProps -and ($approvedProps.PSObject.Properties.Name -contains $p.Name)) {
          $bytes = $approvedProps.($p.Name)
          if ($bytes -is [byte[]] -and $bytes.Length -gt 0 -and ($bytes[0] -eq 3 -or $bytes[0] -eq 1)) {
            $enabled = $false
          }
        }
        $items += [PSCustomObject]@{
          id = "$($h.Loc)::$($p.Name)"
          name = $p.Name
          command = [string]$p.Value
          location = $h.Loc
          enabled = $enabled
        }
      }
    }
  }
}
$items | ConvertTo-Json -Compress
"#;

    let out = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    let mut results = Vec::new();
    if let Ok(output) = out {
        let raw = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if !raw.is_empty() {
            let parsed: Option<Vec<serde_json::Value>> = if raw.starts_with('[') {
                serde_json::from_str(&raw).ok()
            } else {
                serde_json::from_str::<serde_json::Value>(&raw)
                    .ok()
                    .map(|v| vec![v])
            };
            if let Some(arr) = parsed {
                for v in arr {
                    let Some(id) = v.get("id").and_then(|x| x.as_str()) else {
                        continue;
                    };
                    let Some(name) = v.get("name").and_then(|x| x.as_str()) else {
                        continue;
                    };
                    let cmd = v
                        .get("command")
                        .and_then(|x| x.as_str())
                        .unwrap_or("")
                        .to_string();
                    let loc = v
                        .get("location")
                        .and_then(|x| x.as_str())
                        .unwrap_or("HKCU")
                        .to_string();
                    let enabled = v.get("enabled").and_then(|x| x.as_bool()).unwrap_or(true);
                    let impact = estimate_startup_impact(name, &cmd);
                    results.push(StartupItem {
                        id: id.to_string(),
                        name: name.to_string(),
                        command: cmd,
                        location: loc,
                        enabled,
                        impact,
                    });
                }
            }
        }
    }
    results
}

#[cfg(not(windows))]
pub fn list_startup_items() -> Vec<StartupItem> {
    Vec::new()
}

fn estimate_startup_impact(name: &str, command: &str) -> String {
    let s = format!("{name} {command}").to_lowercase();
    if s.contains("steam")
        || s.contains("discord")
        || s.contains("epic")
        || s.contains("teams")
        || s.contains("onedrive")
        || s.contains("spotify")
        || s.contains("adobe")
        || s.contains("chrome")
        || s.contains("edge")
    {
        "Alto".to_string()
    } else if s.contains("security") || s.contains("audio") || s.contains("realtek") {
        "Bajo".to_string()
    } else {
        "Medio".to_string()
    }
}

/// Non-destructively enables/disables a Windows startup app via the native StartupApproved\Run binary key.
pub fn toggle_startup_item(state: &AppState, item_id: &str, enabled: bool) -> Result<String, String> {
    let (loc, name) = item_id
        .split_once("::")
        .ok_or_else(|| "Identificador de elemento de inicio inválido.".to_string())?;

    let _ = crate::core::safety::record_snapshot(
        state,
        "startup",
        &format!("Inicio de Windows: {name}"),
        1,
        serde_json::json!({
            "startup": [{ "id": item_id, "enabled": !enabled }]
        }),
    );

    #[cfg(windows)]
    {
        use std::process::Command;
        let reg_path = if loc == "HKLM" {
            r"HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"
        } else {
            r"HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"
        };
        let first_byte = if enabled { 2 } else { 3 };
        let safe_name = name.replace('\'', "''");
        let script = format!(
            "if (-not (Test-Path '{reg_path}')) {{ New-Item -Path '{reg_path}' -Force | Out-Null }}; \
             $bytes = [byte[]]({first_byte},0,0,0,0,0,0,0,0,0,0,0); \
             Set-ItemProperty -Path '{reg_path}' -Name '{safe_name}' -Value $bytes -Type Binary -ErrorAction Stop"
        );
        let output = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Error actualizando registro de inicio: {e}"))?;

        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr);
            return Err(format!("No se pudo modificar {name}: {err}"));
        }
    }

    let _ = loc;
    Ok(if enabled {
        format!("{name} activado en el inicio de Windows.")
    } else {
        format!("{name} desactivado del inicio de Windows (reversible).")
    })
}

#[cfg(windows)]
fn query_service_status_win32(service_name: &str) -> String {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::System::Services::{
        CloseServiceHandle, OpenSCManagerW, OpenServiceW, QueryServiceStatusEx, SC_MANAGER_CONNECT,
        SC_STATUS_PROCESS_INFO, SERVICE_QUERY_STATUS, SERVICE_RUNNING, SERVICE_START_PENDING,
        SERVICE_STATUS_PROCESS, SERVICE_STOPPED, SERVICE_STOP_PENDING,
    };

    let wide: Vec<u16> = OsStr::new(service_name)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    unsafe {
        let Ok(scm) = OpenSCManagerW(None, None, SC_MANAGER_CONNECT) else {
            return "No disponible".to_string();
        };
        let svc = OpenServiceW(scm, PCWSTR(wide.as_ptr()), SERVICE_QUERY_STATUS);
        let status_str = if let Ok(h_svc) = svc {
            let mut ssp = SERVICE_STATUS_PROCESS::default();
            let mut needed = 0u32;
            let buf = std::slice::from_raw_parts_mut(
                &mut ssp as *mut SERVICE_STATUS_PROCESS as *mut u8,
                std::mem::size_of::<SERVICE_STATUS_PROCESS>(),
            );
            let res = if QueryServiceStatusEx(h_svc, SC_STATUS_PROCESS_INFO, Some(buf), &mut needed)
                .is_ok()
            {
                match ssp.dwCurrentState {
                    SERVICE_RUNNING | SERVICE_START_PENDING => "En ejecución",
                    SERVICE_STOPPED | SERVICE_STOP_PENDING => "Detenido",
                    _ => "Pausado",
                }
            } else {
                "Desconocido"
            };
            let _ = CloseServiceHandle(h_svc);
            res.to_string()
        } else {
            "No instalado".to_string()
        };
        let _ = CloseServiceHandle(scm);
        status_str
    }
}

#[cfg(not(windows))]
fn query_service_status_win32(_service_name: &str) -> String {
    "Detenido".to_string()
}

pub fn list_optional_services(state: &AppState) -> Vec<ServiceItem> {
    let paused_set: Vec<String> = state
        .config
        .lock()
        .map(|c| c.paused_services_by_kerno.clone())
        .unwrap_or_default();

    OPTIONAL_SERVICES
        .iter()
        .map(|entry| {
            let status = query_service_status_win32(entry.name);
            ServiceItem {
                name: entry.name.to_string(),
                display_name: entry.display_name.to_string(),
                description: entry.description.to_string(),
                category: entry.category.to_string(),
                status,
                safe_to_pause: true,
                paused_by_kerno: paused_set.iter().any(|s| s.eq_ignore_ascii_case(entry.name)),
            }
        })
        .collect()
}

pub fn set_service_paused(
    state: &AppState,
    service_name: &str,
    pause: bool,
) -> Result<ServiceActionResult, String> {
    let Some(entry) = OPTIONAL_SERVICES
        .iter()
        .find(|s| s.name.eq_ignore_ascii_case(service_name))
    else {
        return Err(format!(
            "El servicio '{service_name}' no está en la lista segura de servicios reversibles."
        ));
    };

    let previous_status = query_service_status_win32(entry.name);

    let snap = crate::core::safety::record_snapshot(
        state,
        "services",
        &format!(
            "{}: {}",
            if pause { "Pausar servicio" } else { "Restaurar servicio" },
            entry.display_name
        ),
        1,
        serde_json::json!({
            "serviceName": entry.name,
            "previousStatus": previous_status
        }),
    )
    .ok();

    #[cfg(windows)]
    {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        use windows::core::PCWSTR;
        use windows::Win32::System::Services::{
            CloseServiceHandle, ControlService, OpenSCManagerW, OpenServiceW, StartServiceW,
            SC_MANAGER_CONNECT, SERVICE_CONTROL_STOP, SERVICE_START, SERVICE_STATUS, SERVICE_STOP,
        };

        if !crate::core::shell::is_process_elevated() {
            return Err(
                "Gestionar servicios de Windows requiere permisos de Administrador (instala la tarea elevada en Ajustes)."
                    .to_string(),
            );
        }

        let wide: Vec<u16> = OsStr::new(entry.name)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        unsafe {
            let scm = OpenSCManagerW(None, None, SC_MANAGER_CONNECT)
                .map_err(|e| format!("No se pudo abrir el Administrador de Servicios: {e}"))?;
            let access = if pause { SERVICE_STOP } else { SERVICE_START };
            let h_svc = OpenServiceW(scm, PCWSTR(wide.as_ptr()), access);
            let op_res = match h_svc {
                Ok(svc) => {
                    let r = if pause {
                        let mut status = SERVICE_STATUS::default();
                        ControlService(svc, SERVICE_CONTROL_STOP, &mut status)
                            .map(|_| ())
                            .map_err(|e| format!("No se pudo detener {}: {e}", entry.name))
                    } else {
                        StartServiceW(svc, None)
                            .map_err(|e| format!("No se pudo iniciar {}: {e}", entry.name))
                    };
                    let _ = CloseServiceHandle(svc);
                    r
                }
                Err(e) => Err(format!("No se pudo abrir el servicio {}: {e}", entry.name)),
            };
            let _ = CloseServiceHandle(scm);
            // Ignore already-stopped / already-running edge cases if current state matches target
            if let Err(err_msg) = op_res {
                let current_now = query_service_status_win32(entry.name);
                let target_met = (pause && current_now == "Detenido")
                    || (!pause && current_now == "En ejecución");
                if !target_met {
                    return Err(err_msg);
                }
            }
        }
    }

    if let Ok(mut cfg) = state.config.lock() {
        if pause {
            if !cfg
                .paused_services_by_kerno
                .iter()
                .any(|s| s.eq_ignore_ascii_case(entry.name))
            {
                cfg.paused_services_by_kerno.push(entry.name.to_string());
            }
        } else {
            cfg.paused_services_by_kerno
                .retain(|s| !s.eq_ignore_ascii_case(entry.name));
        }
    }
    let _ = state.save_config();

    let new_status = if pause {
        "Detenido".to_string()
    } else {
        "En ejecución".to_string()
    };

    Ok(ServiceActionResult {
        service_name: entry.name.to_string(),
        new_status,
        snapshot_id: snap.map(|s| s.id),
        message: if pause {
            format!("{} pausado temporalmente.", entry.display_name)
        } else {
            format!("{} restaurado correctamente.", entry.display_name)
        },
    })
}

pub fn restore_all_paused_services(state: &AppState) -> Result<usize, String> {
    let to_restore: Vec<String> = state
        .config
        .lock()
        .map(|c| c.paused_services_by_kerno.clone())
        .unwrap_or_default();

    let mut restored = 0usize;
    for svc in to_restore {
        if set_service_paused(state, &svc, false).is_ok() {
            restored += 1;
        }
    }
    Ok(restored)
}
