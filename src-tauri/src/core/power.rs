use crate::models::{AppPowerOverride, BatteryInfo, PowerProfileConfig, PowerState};
use crate::state::AppState;
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
use crate::core::shell::CREATE_NO_WINDOW;

/// Queries real laptop AC/DC and battery telemetry via Win32 GetSystemPowerStatus.
#[cfg(windows)]
pub fn get_battery_info() -> BatteryInfo {
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};

    unsafe {
        let mut status = SYSTEM_POWER_STATUS::default();
        if GetSystemPowerStatus(&mut status).is_ok() {
            let has_battery = (status.BatteryFlag & 128) == 0;
            let is_ac_online = status.ACLineStatus == 1;
            let is_charging = (status.BatteryFlag & 8) != 0;
            let percent = if status.BatteryLifePercent <= 100 {
                status.BatteryLifePercent
            } else {
                100
            };
            let remaining_minutes = if status.BatteryLifeTime != u32::MAX && !is_ac_online {
                Some(status.BatteryLifeTime / 60)
            } else {
                None
            };
            return BatteryInfo {
                has_battery,
                is_ac_online,
                percent,
                is_charging,
                remaining_minutes,
            };
        }
    }
    crate::core::shell::fallback_battery()
}

#[cfg(not(windows))]
pub fn get_battery_info() -> BatteryInfo {
    crate::core::shell::fallback_battery()
}

#[cfg(windows)]
fn run_powercfg(args: &[&str]) -> bool {
    Command::new("powercfg")
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

#[cfg(windows)]
fn get_active_windows_plan_name() -> String {
    let out = Command::new("powercfg")
        .args(["/getactivescheme"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    if let Ok(output) = out {
        let text = String::from_utf8_lossy(&output.stdout);
        if let Some(start) = text.find('(') {
            if let Some(end) = text[start..].find(')') {
                return text[start + 1..start + end].trim().to_string();
            }
        }
    }
    "Equilibrado".to_string()
}

#[cfg(not(windows))]
fn get_active_windows_plan_name() -> String {
    "Equilibrado".to_string()
}

/// Applies Windows power plan, CPU max state (PROCTHROTTLEMAX), and Turbo Boost mode (PERFBOOSTMODE).
pub fn apply_power_profile_native(profile: &PowerProfileConfig) -> Result<(), String> {
    #[cfg(windows)]
    {
        let max_cpu = profile.max_cpu_percent.clamp(35, 100).to_string();
        // PERFBOOSTMODE: 2 = Aggressive (Turbo active), 0 = Disabled (low heat & silent fans)
        let boost_mode = if profile.turbo_boost_enabled { "2" } else { "0" };

        // Attempt switching Windows power scheme (fallback to Balanced if High Performance GUID is hidden by Modern Standby)
        if !run_powercfg(&["/setactive", &profile.windows_plan_guid]) {
            let _ = run_powercfg(&["/setactive", "381b4222-f694-41f0-9685-ff5bb260df2e"]);
        }

        // Apply Maximum Processor State for both AC and DC on active scheme
        let _ = run_powercfg(&[
            "/setacvalueindex",
            "SCHEME_CURRENT",
            "SUB_PROCESSOR",
            "PROCTHROTTLEMAX",
            &max_cpu,
        ]);
        let _ = run_powercfg(&[
            "/setdcvalueindex",
            "SCHEME_CURRENT",
            "SUB_PROCESSOR",
            "PROCTHROTTLEMAX",
            &max_cpu,
        ]);

        // Apply Processor Performance Boost Mode (Turbo Boost)
        let _ = run_powercfg(&[
            "/setacvalueindex",
            "SCHEME_CURRENT",
            "SUB_PROCESSOR",
            "PERFBOOSTMODE",
            boost_mode,
        ]);
        let _ = run_powercfg(&[
            "/setdcvalueindex",
            "SCHEME_CURRENT",
            "SUB_PROCESSOR",
            "PERFBOOSTMODE",
            boost_mode,
        ]);

        // Commit changes immediately
        let _ = run_powercfg(&["/setactive", "SCHEME_CURRENT"]);
    }

    if profile.trim_ram_on_switch {
        let _ = crate::core::ram::purge_ram_deep();
    }

    Ok(())
}

pub fn get_power_state(state: &AppState) -> PowerState {
    let battery = get_battery_info();
    let cfg = state.config.lock().ok();
    let (auto_switch, ac_profile, battery_profile) = cfg
        .map(|c| {
            (
                c.auto_switch_power,
                c.ac_profile.clone(),
                c.battery_profile.clone(),
            )
        })
        .unwrap_or_else(|| {
            let d = crate::models::KernoConfig::default();
            (d.auto_switch_power, d.ac_profile, d.battery_profile)
        });

    let active_profile_id = state
        .active_power_profile_id
        .lock()
        .map(|g| g.clone())
        .unwrap_or_else(|_| {
            if battery.is_ac_online {
                ac_profile.id.clone()
            } else {
                battery_profile.id.clone()
            }
        });

    let override_active = state
        .active_power_override
        .lock()
        .ok()
        .and_then(|g| g.clone());

    let active_cfg = if active_profile_id == battery_profile.id {
        &battery_profile
    } else {
        &ac_profile
    };

    let estimated_temp_profile = if !active_cfg.turbo_boost_enabled && active_cfg.max_cpu_percent <= 80 {
        "Fresco y silencioso (Turbo desactivado)".to_string()
    } else if active_cfg.max_cpu_percent <= 90 {
        "Equilibrado".to_string()
    } else {
        "Máxima potencia (Turbo activo)".to_string()
    };

    PowerState {
        battery,
        auto_switch_enabled: auto_switch,
        active_profile_id,
        override_active,
        ac_profile,
        battery_profile,
        current_windows_plan: get_active_windows_plan_name(),
        estimated_temp_profile,
    }
}

pub fn update_power_config(
    state: &AppState,
    auto_switch_enabled: bool,
    ac_profile: PowerProfileConfig,
    battery_profile: PowerProfileConfig,
) -> Result<PowerState, String> {
    let prev = get_power_state(state);
    let _ = crate::core::safety::record_snapshot(
        state,
        "power",
        "Configuración de energía AC / Batería",
        2,
        serde_json::json!({
            "power": {
                "acProfile": prev.ac_profile,
                "batteryProfile": prev.battery_profile,
                "autoSwitch": prev.auto_switch_enabled
            }
        }),
    );

    {
        let mut cfg = state
            .config
            .lock()
            .map_err(|_| "No se pudo bloquear la configuración.".to_string())?;
        cfg.auto_switch_power = auto_switch_enabled;
        cfg.ac_profile = ac_profile.clone();
        cfg.battery_profile = battery_profile.clone();
    }
    state.save_config()?;

    // Immediately apply matching profile if no app override is active
    let has_override = state
        .active_power_override
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .is_some();
    if !has_override {
        let bat = get_battery_info();
        let target = if bat.is_ac_online {
            &ac_profile
        } else {
            &battery_profile
        };
        apply_power_profile_native(target)?;
        if let Ok(mut id) = state.active_power_profile_id.lock() {
            *id = target.id.clone();
        }
    }

    Ok(get_power_state(state))
}

pub fn activate_profile_by_id(state: &AppState, profile_id: &str) -> Result<PowerState, String> {
    let (ac, bat) = {
        let cfg = state
            .config
            .lock()
            .map_err(|_| "No se pudo leer configuración de energía.".to_string())?;
        (cfg.ac_profile.clone(), cfg.battery_profile.clone())
    };

    let target = if profile_id == bat.id { &bat } else { &ac };
    apply_power_profile_native(target)?;

    if let Ok(mut id) = state.active_power_profile_id.lock() {
        *id = target.id.clone();
    }
    if let Ok(mut ov) = state.active_power_override.lock() {
        *ov = None;
    }

    Ok(get_power_state(state))
}

pub fn apply_app_override(state: &AppState, mode: &AppPowerOverride) -> Result<String, String> {
    let (ac, bat) = {
        let cfg = state
            .config
            .lock()
            .map_err(|_| "No se pudo leer perfiles de energía.".to_string())?;
        (cfg.ac_profile.clone(), cfg.battery_profile.clone())
    };

    let (target, label) = match mode {
        AppPowerOverride::Turbo => (ac, "Turbo (Sobrescritura de app)".to_string()),
        AppPowerOverride::Eco => (bat, "Ahorro Eco (Sobrescritura de app)".to_string()),
        AppPowerOverride::Balanced => (
            PowerProfileConfig {
                id: "balanced_override".to_string(),
                name: "Equilibrado".to_string(),
                windows_plan_guid: "381b4222-f694-41f0-9685-ff5bb260df2e".to_string(),
                max_cpu_percent: 90,
                turbo_boost_enabled: true,
                trim_ram_on_switch: false,
                description: "Equilibrado temporal por aplicación.".to_string(),
            },
            "Equilibrado (Sobrescritura de app)".to_string(),
        ),
        AppPowerOverride::Auto => return Ok("Automático".to_string()),
    };

    apply_power_profile_native(&target)?;
    if let Ok(mut id) = state.active_power_profile_id.lock() {
        *id = target.id;
    }
    if let Ok(mut ov) = state.active_power_override.lock() {
        *ov = Some(label.clone());
    }
    Ok(label)
}

pub fn clear_app_override(state: &AppState) -> Result<PowerState, String> {
    if let Ok(mut ov) = state.active_power_override.lock() {
        *ov = None;
    }
    let bat = get_battery_info();
    let (ac, b_prof) = {
        let cfg = state
            .config
            .lock()
            .map_err(|_| "Error leyendo perfiles de energía.".to_string())?;
        (cfg.ac_profile.clone(), cfg.battery_profile.clone())
    };
    let target = if bat.is_ac_online { &ac } else { &b_prof };
    apply_power_profile_native(target)?;
    if let Ok(mut id) = state.active_power_profile_id.lock() {
        *id = target.id.clone();
    }
    Ok(get_power_state(state))
}

/// Polled periodically by background thread: switches AC/Battery power profile automatically when charger is plugged/unplugged.
pub fn poll_and_auto_switch(state: &AppState) {
    let auto_enabled = state
        .config
        .lock()
        .map(|c| c.auto_switch_power)
        .unwrap_or(false);
    if !auto_enabled {
        return;
    }

    // Do not interrupt active per-app override
    let has_override = state
        .active_power_override
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .is_some();
    if has_override {
        return;
    }

    let bat = get_battery_info();
    let changed = {
        let Ok(mut last) = state.last_ac_state.lock() else {
            return;
        };
        if *last != Some(bat.is_ac_online) {
            *last = Some(bat.is_ac_online);
            true
        } else {
            false
        }
    };

    if changed {
        let target = state.config.lock().ok().map(|c| {
            if bat.is_ac_online {
                c.ac_profile.clone()
            } else {
                c.battery_profile.clone()
            }
        });
        if let Some(prof) = target {
            let _ = apply_power_profile_native(&prof);
            if let Ok(mut id) = state.active_power_profile_id.lock() {
                *id = prof.id;
            }
        }
    }
}
