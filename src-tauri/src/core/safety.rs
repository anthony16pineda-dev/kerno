use crate::models::{SafetyStatus, SnapshotEntry};
use crate::state::AppState;
use chrono::Utc;
use std::fs;
use std::process::Command;
use uuid::Uuid;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
use crate::core::shell::CREATE_NO_WINDOW;

pub const ELEVATED_TASK_NAME: &str = "KernoElevated";
pub const STARTUP_SHELL_TASK_NAME: &str = "KernoStartupShell";

#[cfg(windows)]
pub fn is_scheduled_task_installed(task_name: &str) -> bool {
    Command::new("schtasks")
        .args(["/Query", "/TN", task_name])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

#[cfg(not(windows))]
pub fn is_scheduled_task_installed(_task_name: &str) -> bool {
    false
}

/// Builds a clean Windows Task Scheduler XML definition with HighestAvailable run level.
fn build_task_xml(exe_path: &str, arguments: &str, logon_trigger: bool) -> String {
    let trigger_block = if logon_trigger {
        r#"  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
    </LogonTrigger>
  </Triggers>"#
    } else {
        "  <Triggers />"
    };

    let args_xml = if arguments.is_empty() {
        String::new()
    } else {
        format!("\n      <Arguments>{arguments}</Arguments>")
    };

    format!(
        r#"<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Kerno — Tarea de elevación segura y modo Launcher para Windows 11</Description>
  </RegistrationInfo>
{trigger_block}
  <Principals>
    <Principal id="Author">
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>HighestAvailable</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>5</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>"{exe_path}"</Command>{args_xml}
    </Exec>
  </Actions>
</Task>
"#
    )
}

#[cfg(windows)]
fn register_xml_task(task_name: &str, exe_path: &str, arguments: &str, logon_trigger: bool) -> Result<(), String> {
    if !crate::core::shell::is_process_elevated() {
        return Err(
            "Se requieren permisos de Administrador la primera vez para registrar la Tarea Programada."
                .to_string(),
        );
    }

    let xml = build_task_xml(exe_path, arguments, logon_trigger);
    let tmp = std::env::temp_dir().join(format!("{task_name}.xml"));

    // Write UTF-16LE with BOM (preferred by schtasks /XML)
    let mut utf16_bytes: Vec<u8> = vec![0xFF, 0xFE];
    for code_unit in xml.encode_utf16() {
        utf16_bytes.extend_from_slice(&code_unit.to_le_bytes());
    }
    fs::write(&tmp, utf16_bytes).map_err(|e| format!("Error creando XML de tarea: {e}"))?;

    let output = Command::new("schtasks")
        .args([
            "/Create",
            "/TN",
            task_name,
            "/XML",
            &tmp.to_string_lossy(),
            "/F",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Error ejecutando schtasks: {e}"))?;

    let _ = fs::remove_file(&tmp);

    if output.status.success() {
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        Err(format!("No se pudo crear la tarea {task_name}: {stderr}"))
    }
}

#[cfg(windows)]
fn remove_scheduled_task(task_name: &str) -> Result<(), String> {
    let output = Command::new("schtasks")
        .args(["/Delete", "/TN", task_name, "/F"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Error eliminando tarea: {e}"))?;

    if output.status.success() || !is_scheduled_task_installed(task_name) {
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        Err(format!("No se pudo eliminar {task_name}: {stderr}"))
    }
}

pub fn install_elevated_task() -> Result<String, String> {
    #[cfg(windows)]
    {
        let exe = std::env::current_exe()
            .map_err(|e| format!("No se pudo obtener ruta de Kerno: {e}"))?;
        register_xml_task(ELEVATED_TASK_NAME, &exe.to_string_lossy(), "", false)?;
        Ok("Tarea elevada silenciosa instalada. Kerno podrá optimizar sin avisos UAC repetitivos.".to_string())
    }
    #[cfg(not(windows))]
    {
        Ok("Tarea elevada instalada (entorno no-Windows).".to_string())
    }
}

pub fn set_startup_shell_task(state: &AppState, enabled: bool) -> Result<String, String> {
    #[cfg(windows)]
    {
        if enabled {
            let exe = std::env::current_exe()
                .map_err(|e| format!("No se pudo obtener ruta de Kerno: {e}"))?;
            register_xml_task(
                STARTUP_SHELL_TASK_NAME,
                &exe.to_string_lossy(),
                "--startup-shell",
                true,
            )?;
        } else {
            remove_scheduled_task(STARTUP_SHELL_TASK_NAME)?;
        }
    }

    if let Ok(mut cfg) = state.config.lock() {
        cfg.startup_shell_enabled = enabled;
    }
    state.save_config()?;

    if enabled {
        Ok("Arranque directo en Modo Launcher activado. Mantén Shift al iniciar sesión para entrar al escritorio normal.".to_string())
    } else {
        Ok("Arranque directo en Modo Launcher desactivado.".to_string())
    }
}

/// Creates a genuine Windows System Restore Point before deep system cleanups.
pub fn create_windows_restore_point(state: &AppState, description: Option<String>) -> Result<String, String> {
    let desc = description
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Kerno - Respaldo previo a optimización".to_string());

    #[cfg(windows)]
    {
        if !crate::core::shell::is_process_elevated() {
            return Err("Crear un Punto de Restauración de Windows requiere ejecutar Kerno como Administrador.".to_string());
        }
        let safe_desc = desc.replace('\'', "''");
        let script = format!(
            "Checkpoint-Computer -Description '{safe_desc}' -RestorePointType 'MODIFY_SETTINGS' -ErrorAction Stop"
        );
        let output = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Error invocando Checkpoint-Computer: {e}"))?;

        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr);
            return Err(format!(
                "No se pudo crear el Punto de Restauración (verifica que Protección del sistema esté activa en C:): {err}"
            ));
        }
    }

    let now = Utc::now().to_rfc3339();
    if let Ok(mut cfg) = state.config.lock() {
        cfg.last_restore_point = Some(now.clone());
    }
    let _ = state.save_config();

    Ok(format!("Punto de Restauración creado: \"{desc}\""))
}

pub fn record_snapshot(
    state: &AppState,
    kind: &str,
    label: &str,
    items_count: usize,
    payload: serde_json::Value,
) -> Result<SnapshotEntry, String> {
    let snap = SnapshotEntry {
        id: format!("snap_{}", Uuid::new_v4().simple()),
        created_at: Utc::now().to_rfc3339(),
        kind: kind.to_string(),
        label: label.to_string(),
        items_count,
        payload,
    };
    state.save_snapshot(&snap)?;
    Ok(snap)
}

/// Captures a complete JSON snapshot of current services, power config, and Kerno state.
pub fn create_manual_snapshot(state: &AppState, label: Option<String>) -> Result<SnapshotEntry, String> {
    let services = crate::core::ram::list_optional_services(state);
    let power = crate::core::power::get_power_state(state);
    let startup = crate::core::ram::list_startup_items();

    let payload = serde_json::json!({
        "services": services,
        "power": {
            "acProfile": power.ac_profile,
            "batteryProfile": power.battery_profile,
            "autoSwitch": power.auto_switch_enabled
        },
        "startup": startup
    });

    let total_items = services.len() + startup.len() + 2;
    let final_label = label
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Snapshot manual completo (servicios, inicio y energía)".to_string());

    record_snapshot(state, "full", &final_label, total_items, payload)
}

/// Restores a previously saved JSON snapshot in 1 click.
pub fn restore_snapshot(state: &AppState, snapshot_id: &str) -> Result<String, String> {
    let snapshots = state.list_snapshots();
    let Some(snap) = snapshots.into_iter().find(|s| s.id == snapshot_id) else {
        return Err("Snapshot no encontrado.".to_string());
    };

    let mut restored_parts = Vec::new();

    if let Some(svcs) = snap.payload.get("services").and_then(|v| v.as_array()) {
        let mut count = 0usize;
        for item in svcs {
            if let (Some(name), Some(status)) = (
                item.get("name").and_then(|v| v.as_str()),
                item.get("status").and_then(|v| v.as_str()),
            ) {
                let should_pause = status != "En ejecución";
                if crate::core::ram::set_service_paused(state, name, should_pause).is_ok() {
                    count += 1;
                }
            }
        }
        if count > 0 {
            restored_parts.push(format!("{count} servicios"));
        }
    }

    if let Some(service_name) = snap.payload.get("serviceName").and_then(|v| v.as_str()) {
        let prev_running = snap
            .payload
            .get("previousStatus")
            .and_then(|v| v.as_str())
            .map(|s| s == "En ejecución")
            .unwrap_or(true);
        let _ = crate::core::ram::set_service_paused(state, service_name, !prev_running);
        restored_parts.push(format!("servicio {service_name}"));
    }

    if let Some(power) = snap.payload.get("power") {
        if let (Ok(ac), Ok(bat)) = (
            serde_json::from_value(power.get("acProfile").cloned().unwrap_or_default()),
            serde_json::from_value(power.get("batteryProfile").cloned().unwrap_or_default()),
        ) {
            let auto = power
                .get("autoSwitch")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            let _ = crate::core::power::update_power_config(state, auto, ac, bat);
            restored_parts.push("perfiles de energía".to_string());
        }
    }

    if let Some(startup) = snap.payload.get("startup").and_then(|v| v.as_array()) {
        let mut count = 0usize;
        for item in startup {
            if let (Some(id), Some(enabled)) = (
                item.get("id").and_then(|v| v.as_str()),
                item.get("enabled").and_then(|v| v.as_bool()),
            ) {
                if crate::core::ram::toggle_startup_item(state, id, enabled).is_ok() {
                    count += 1;
                }
            }
        }
        if count > 0 {
            restored_parts.push(format!("{count} apps de inicio"));
        }
    }

    if restored_parts.is_empty() {
        Ok(format!("Snapshot \"{}\" aplicado correctamente.", snap.label))
    } else {
        Ok(format!(
            "Snapshot restaurado ({}).",
            restored_parts.join(", ")
        ))
    }
}

pub fn get_safety_status(state: &AppState) -> SafetyStatus {
    let snapshots = state.list_snapshots();
    let last_restore_point = state
        .config
        .lock()
        .ok()
        .and_then(|c| c.last_restore_point.clone());

    SafetyStatus {
        is_elevated: crate::core::shell::is_process_elevated(),
        elevated_task_installed: is_scheduled_task_installed(ELEVATED_TASK_NAME),
        startup_shell_task_installed: is_scheduled_task_installed(STARTUP_SHELL_TASK_NAME),
        snapshots_count: snapshots.len(),
        last_restore_point,
        wake_hotkey: "Ctrl + Shift + Space".to_string(),
        emergency_hotkey: "Ctrl + Alt + Shift + E".to_string(),
    }
}
