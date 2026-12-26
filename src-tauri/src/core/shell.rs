use crate::models::{BatteryInfo, RunningWindow, ShellStatus, SystemControlsState, SystemMetrics, WifiInfo};
use crate::state::{AppState, EXPLORER_SUSPENDED_GLOBAL};
use std::sync::atomic::Ordering;
use sysinfo::{Disks, System};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Install a panic hook so if Kerno ever crashes while explorer.exe is stopped,
/// Windows Explorer is restored immediately (never leaving a black screen).
pub fn install_explorer_panic_guard() {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        if EXPLORER_SUSPENDED_GLOBAL.load(Ordering::SeqCst) {
            let _ = start_explorer();
            EXPLORER_SUSPENDED_GLOBAL.store(false, Ordering::SeqCst);
        }
        default_hook(info);
    }));
}

/// Returns true if the user is holding the Shift key (used during startup shell takeover to bypass safely).
#[cfg(windows)]
pub fn is_shift_key_held() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_SHIFT};
    unsafe { (GetAsyncKeyState(VK_SHIFT.0 as i32) as u16 & 0x8000) != 0 }
}

#[cfg(not(windows))]
pub fn is_shift_key_held() -> bool {
    false
}

/// Checks if the current process has Windows Administrator elevation.
#[cfg(windows)]
pub fn is_process_elevated() -> bool {
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut elevation = TOKEN_ELEVATION::default();
        let mut ret_len = 0u32;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            Some(&mut elevation as *mut _ as *mut _),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut ret_len,
        )
        .is_ok();
        let _ = CloseHandle(token);
        ok && elevation.TokenIsElevated != 0
    }
}

#[cfg(not(windows))]
pub fn is_process_elevated() -> bool {
    false
}

/// Apply native Windows 11 Dark Mode + Mica backdrop to the main Tauri window.
#[cfg(windows)]
pub fn apply_windows11_mica(window: &tauri::WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_SYSTEMBACKDROP_TYPE, DWMWA_USE_IMMERSIVE_DARK_MODE,
    };

    if let Ok(hwnd_raw) = window.hwnd() {
        let hwnd = HWND(hwnd_raw.0);
        unsafe {
            let dark: i32 = 1;
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_USE_IMMERSIVE_DARK_MODE,
                &dark as *const _ as *const _,
                std::mem::size_of::<i32>() as u32,
            );
            // DWMSBT_MAINWINDOW = 2 (Mica)
            let backdrop: i32 = 2;
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_SYSTEMBACKDROP_TYPE,
                &backdrop as *const _ as *const _,
                std::mem::size_of::<i32>() as u32,
            );
        }
    }
}

#[cfg(not(windows))]
pub fn apply_windows11_mica(_window: &tauri::WebviewWindow) {}

/// Check whether explorer.exe is currently running.
#[cfg(windows)]
pub fn is_explorer_running() -> bool {
    let mut sys = System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    sys.processes()
        .values()
        .any(|p| p.name().to_string_lossy().eq_ignore_ascii_case("explorer.exe"))
}

#[cfg(not(windows))]
pub fn is_explorer_running() -> bool {
    true
}

/// Gracefully shuts down explorer.exe via WM_USER + 436 (the official "Exit Explorer" message).
/// Because Explorer exits cleanly with code 0, Winlogon does NOT auto-restart it and
/// AutoRestartShell stays intact (so reboots/crashes always recover safely).
#[cfg(windows)]
pub fn stop_explorer_gracefully() -> Result<(), String> {
    use std::time::{Duration, Instant};
    use windows::core::w;
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, PostMessageW, WM_USER};

    if !is_explorer_running() {
        return Ok(());
    }

    unsafe {
        if let Ok(tray_hwnd) = FindWindowW(w!("Shell_TrayWnd"), None) {
            if !tray_hwnd.0.is_null() {
                let _ = PostMessageW(tray_hwnd, WM_USER + 436, WPARAM(0), LPARAM(0));
            }
        }
    }

    let deadline = Instant::now() + Duration::from_millis(2500);
    while Instant::now() < deadline {
        if !is_explorer_running() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(120));
    }

    if is_explorer_running() {
        return Err(
            "explorer.exe no respondió al cierre suave. Puedes intentarlo de nuevo o seguir usando Kerno sin detener el escritorio."
                .to_string(),
        );
    }

    Ok(())
}

#[cfg(not(windows))]
pub fn stop_explorer_gracefully() -> Result<(), String> {
    Ok(())
}

/// Launches explorer.exe cleanly (at Medium IL when possible so Windows Shell works normally even if Kerno is elevated).
#[cfg(windows)]
pub fn start_explorer() -> Result<(), String> {
    use std::process::Command;

    if is_explorer_running() {
        return Ok(());
    }

    let windir = std::env::var("WINDIR").unwrap_or_else(|_| r"C:\Windows".to_string());
    let explorer_path = format!(r"{}\explorer.exe", windir);

    if is_process_elevated() {
        // Attempt standard medium-integrity launch via runas trustlevel (non-interactive on Windows 11)
        let _ = Command::new("runas")
            .args(["/trustlevel:0x20000", &explorer_path])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
        std::thread::sleep(std::time::Duration::from_millis(650));
        if is_explorer_running() {
            return Ok(());
        }
    }

    // Standard fallback: explorer.exe on Windows 11 self-de-elevates its shell desktop instance
    Command::new(&explorer_path)
        .spawn()
        .map_err(|e| format!("No se pudo iniciar explorer.exe: {e}"))?;

    Ok(())
}

#[cfg(not(windows))]
pub fn start_explorer() -> Result<(), String> {
    Ok(())
}

pub fn enter_launcher_mode(app: &AppHandle, state: &AppState) -> Result<ShellStatus, String> {
    stop_explorer_gracefully()?;
    state.launcher_mode_active.store(true, Ordering::SeqCst);
    state.set_explorer_suspended(true);

    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_fullscreen(true);
        let _ = win.set_focus();
    }

    Ok(get_shell_status(state))
}

pub fn exit_launcher_mode(app: &AppHandle, state: &AppState) -> Result<ShellStatus, String> {
    let _ = start_explorer();
    state.launcher_mode_active.store(false, Ordering::SeqCst);
    state.set_explorer_suspended(false);
    state.ui_unloaded.store(false, Ordering::SeqCst);

    // Ensure main window is visible and un-fullscreened
    recreate_or_show_main_window(app, state, false);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_fullscreen(false);
        let _ = win.set_focus();
    }

    Ok(get_shell_status(state))
}

/// Emergency hotkey handler (Ctrl+Alt+Shift+E): always restores explorer.exe and wakes Kerno.
pub fn emergency_restore_explorer(app: &AppHandle) {
    let _ = start_explorer();
    EXPLORER_SUSPENDED_GLOBAL.store(false, Ordering::SeqCst);
    if let Some(state) = app.try_state::<AppState>() {
        state.launcher_mode_active.store(false, Ordering::SeqCst);
        state.ui_unloaded.store(false, Ordering::SeqCst);
        let _ = crate::core::ram::restore_all_paused_services(&state);
        recreate_or_show_main_window(app, &state, false);
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.set_fullscreen(false);
            let _ = win.set_focus();
        }
    }
}

/// Destroys the WebView2 main window so only the ~5 MB Rust watchdog remains in RAM while an app runs.
pub fn unload_main_window(app: &AppHandle, state: &AppState) -> bool {
    if let Some(win) = app.get_webview_window("main") {
        state.ui_unloaded.store(true, Ordering::SeqCst);
        win.destroy().is_ok()
    } else {
        false
    }
}

/// Recreates the WebView2 main window if unloaded, or focuses it if already open.
pub fn recreate_or_show_main_window(app: &AppHandle, state: &AppState, fullscreen_if_launcher: bool) {
    state.ui_unloaded.store(false, Ordering::SeqCst);
    let should_fullscreen = fullscreen_if_launcher && state.launcher_mode_active.load(Ordering::SeqCst);

    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        if should_fullscreen {
            let _ = win.set_fullscreen(true);
        }
        let _ = win.set_focus();
        return;
    }

    let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Kerno")
        .inner_size(1240.0, 780.0)
        .min_inner_size(960.0, 640.0)
        .center()
        .decorations(false)
        .resizable(true)
        .fullscreen(should_fullscreen);

    if let Ok(win) = builder.build() {
        apply_windows11_mica(&win);
        let _ = win.set_focus();
    }
}

pub fn get_shell_status(state: &AppState) -> ShellStatus {
    let running = state
        .running_app
        .lock()
        .ok()
        .and_then(|g| g.clone());
    let cfg = state.config.lock().ok();
    let (ui_unload, startup_shell) = cfg
        .map(|c| (c.unload_ui_in_launcher_mode, c.startup_shell_enabled))
        .unwrap_or((true, false));

    ShellStatus {
        launcher_mode_active: state.launcher_mode_active.load(Ordering::SeqCst),
        explorer_running: is_explorer_running(),
        ui_unload_enabled: ui_unload,
        is_elevated: is_process_elevated(),
        startup_shell_enabled: startup_shell
            || crate::core::safety::is_scheduled_task_installed("KernoStartupShell"),
        elevated_task_installed: crate::core::safety::is_scheduled_task_installed("KernoElevated"),
        running_app_name: running.as_ref().map(|(n, _)| n.clone()),
        running_app_pid: running.as_ref().map(|(_, p)| *p),
        platform: std::env::consts::OS.to_string(),
    }
}

/// Collect real-time RAM, CPU, C: disk, process count, and Kerno's own RSS footprint.
pub fn collect_system_metrics() -> SystemMetrics {
    let mut sys = System::new_all();
    sys.refresh_memory();
    sys.refresh_cpu_usage();
    std::thread::sleep(std::time::Duration::from_millis(80));
    sys.refresh_cpu_usage();

    let total_mb = sys.total_memory() / (1024 * 1024);
    let available_mb = sys.available_memory() / (1024 * 1024);
    let used_mb = total_mb.saturating_sub(available_mb);
    let ram_percent = if total_mb > 0 {
        (used_mb as f32 / total_mb as f32) * 100.0
    } else {
        0.0
    };

    let cpu_percent = sys.global_cpu_usage();

    let disks = Disks::new_with_refreshed_list();
    let primary_disk = disks
        .iter()
        .find(|d| {
            let m = d.mount_point().to_string_lossy();
            m.eq_ignore_ascii_case("C:\\") || m == "/"
        })
        .or_else(|| disks.first());

    let (disk_total_gb, disk_free_gb, disk_used_percent) = if let Some(d) = primary_disk {
        let total = d.total_space() as f64 / 1_073_741_824.0;
        let free = d.available_space() as f64 / 1_073_741_824.0;
        let pct = if total > 0.0 {
            (((total - free) / total) * 100.0) as f32
        } else {
            0.0
        };
        (total, free, pct)
    } else {
        (0.0, 0.0, 0.0)
    };

    let current_pid = sysinfo::Pid::from_u32(std::process::id());
    let kerno_rss_mb = sys
        .process(current_pid)
        .map(|p| p.memory() as f32 / (1024.0 * 1024.0))
        .unwrap_or(8.0);

    SystemMetrics {
        ram_total_mb: total_mb,
        ram_used_mb: used_mb,
        ram_available_mb: available_mb,
        ram_percent,
        cpu_percent,
        disk_total_gb,
        disk_free_gb,
        disk_used_percent,
        process_count: sys.processes().len(),
        kerno_rss_mb,
        uptime_seconds: System::uptime(),
    }
}

/// Enumerate visible user top-level windows to power the Launcher Mode window switcher.
#[cfg(windows)]
pub fn list_running_windows() -> Vec<RunningWindow> {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use windows::Win32::Foundation::{BOOL, HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetClassNameW, GetWindowLongW, GetWindowTextLengthW, GetWindowTextW,
        GetWindowThreadProcessId, IsWindowVisible, GWL_EXSTYLE, WS_EX_TOOLWINDOW,
    };

    let mut sys = System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let own_pid = std::process::id();

    let mut collected: Vec<(u64, u32, String)> = Vec::new();

    unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        if !IsWindowVisible(hwnd).as_bool() {
            return BOOL(1);
        }
        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
            return BOOL(1);
        }

        let len = GetWindowTextLengthW(hwnd);
        if len <= 0 {
            return BOOL(1);
        }

        let mut class_buf = [0u16; 128];
        let class_len = GetClassNameW(hwnd, &mut class_buf);
        let class_name =
            OsString::from_wide(&class_buf[..class_len as usize]).to_string_lossy().to_string();
        if matches!(
            class_name.as_str(),
            "Progman"
                | "WorkerW"
                | "Shell_TrayWnd"
                | "Windows.UI.Core.CoreWindow"
                | "ApplicationFrameWindow"
        ) && len == 0
        {
            return BOOL(1);
        }

        let mut title_buf = vec![0u16; (len + 1) as usize];
        let copied = GetWindowTextW(hwnd, &mut title_buf);
        if copied <= 0 {
            return BOOL(1);
        }
        let title = OsString::from_wide(&title_buf[..copied as usize])
            .to_string_lossy()
            .trim()
            .to_string();
        if title.is_empty() || title == "Program Manager" || title == "Kerno" {
            return BOOL(1);
        }

        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));

        let list = &mut *(lparam.0 as *mut Vec<(u64, u32, String)>);
        list.push((hwnd.0 as u64, pid, title));
        BOOL(1)
    }

    unsafe {
        let _ = EnumWindows(Some(enum_proc), LPARAM(&mut collected as *mut _ as isize));
    }

    collected
        .into_iter()
        .filter(|(_, pid, _)| *pid != own_pid)
        .map(|(hwnd, pid, title)| {
            let proc_info = sys.process(sysinfo::Pid::from_u32(pid));
            let process_name = proc_info
                .map(|p| p.name().to_string_lossy().to_string())
                .unwrap_or_else(|| "Aplicación".to_string());
            let memory_mb = proc_info
                .map(|p| p.memory() / (1024 * 1024))
                .unwrap_or(0);
            RunningWindow {
                hwnd,
                pid,
                title,
                process_name,
                memory_mb,
            }
        })
        .collect()
}

#[cfg(not(windows))]
pub fn list_running_windows() -> Vec<RunningWindow> {
    Vec::new()
}

#[cfg(windows)]
pub fn focus_window(hwnd_val: u64) -> Result<(), String> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        IsIconic, SetForegroundWindow, ShowWindow, SW_RESTORE, SW_SHOW,
    };
    let hwnd = HWND(hwnd_val as *mut _);
    unsafe {
        if IsIconic(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_RESTORE);
        } else {
            let _ = ShowWindow(hwnd, SW_SHOW);
        }
        let _ = SetForegroundWindow(hwnd);
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn focus_window(_hwnd_val: u64) -> Result<(), String> {
    Ok(())
}

#[cfg(windows)]
pub fn close_window(hwnd_val: u64) -> Result<(), String> {
    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{PostMessageW, WM_CLOSE};
    let hwnd = HWND(hwnd_val as *mut _);
    unsafe {
        let _ = PostMessageW(hwnd, WM_CLOSE, WPARAM(0), LPARAM(0));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn close_window(_hwnd_val: u64) -> Result<(), String> {
    Ok(())
}

/// Query master system audio volume and mute via Windows Core Audio (IAudioEndpointVolume).
#[cfg(windows)]
fn get_audio_state() -> (u8, bool) {
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{
        eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
    };

    unsafe {
        let init_hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        let result = (|| -> windows::core::Result<(u8, bool)> {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?;
            let endpoint: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
            let scalar = endpoint.GetMasterVolumeLevelScalar()?;
            let muted = endpoint.GetMute()?.as_bool();
            Ok(((scalar * 100.0).round().clamp(0.0, 100.0) as u8, muted))
        })();
        if init_hr.is_ok() {
            CoUninitialize();
        }
        result.unwrap_or((65, false))
    }
}

#[cfg(not(windows))]
fn get_audio_state() -> (u8, bool) {
    (65, false)
}

#[cfg(windows)]
pub fn set_system_volume(percent: u8) -> Result<u8, String> {
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{
        eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
    };

    let clamped = percent.min(100);
    let scalar = (clamped as f32) / 100.0;

    unsafe {
        let init_hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        let res = (|| -> windows::core::Result<()> {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?;
            let endpoint: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
            endpoint.SetMasterVolumeLevelScalar(scalar, std::ptr::null())?;
            Ok(())
        })();
        if init_hr.is_ok() {
            CoUninitialize();
        }
        res.map(|_| clamped)
            .map_err(|e| format!("No se pudo ajustar el volumen: {e}"))
    }
}

#[cfg(not(windows))]
pub fn set_system_volume(percent: u8) -> Result<u8, String> {
    Ok(percent.min(100))
}

#[cfg(windows)]
pub fn set_system_mute(muted: bool) -> Result<bool, String> {
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{
        eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
    };

    unsafe {
        let init_hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        let res = (|| -> windows::core::Result<()> {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?;
            let endpoint: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
            endpoint.SetMute(muted, std::ptr::null())?;
            Ok(())
        })();
        if init_hr.is_ok() {
            CoUninitialize();
        }
        res.map(|_| muted)
            .map_err(|e| format!("No se pudo cambiar silencio: {e}"))
    }
}

#[cfg(not(windows))]
pub fn set_system_mute(muted: bool) -> Result<bool, String> {
    Ok(muted)
}

/// Reads internal laptop screen brightness via WMI WmiMonitorBrightness.
#[cfg(windows)]
fn get_brightness_state() -> (u8, bool) {
    use std::process::Command;
    let out = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object -First 1).CurrentBrightness",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    if let Ok(output) = out {
        let s = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if let Ok(val) = s.parse::<u8>() {
            return (val.min(100), true);
        }
    }
    (75, false)
}

#[cfg(not(windows))]
fn get_brightness_state() -> (u8, bool) {
    (75, true)
}

#[cfg(windows)]
pub fn set_system_brightness(percent: u8) -> Result<u8, String> {
    use std::process::Command;
    let clamped = percent.min(100);
    let script = format!(
        "(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods -ErrorAction Stop).WmiSetBrightness(1, {})",
        clamped
    );
    let output = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Error ajustando brillo: {e}"))?;

    if output.status.success() {
        Ok(clamped)
    } else {
        Err("El monitor actual no admite control WMI de brillo.".to_string())
    }
}

#[cfg(not(windows))]
pub fn set_system_brightness(percent: u8) -> Result<u8, String> {
    Ok(percent.min(100))
}

/// Reads active Wi-Fi SSID and signal strength via `netsh wlan show interfaces` (Spanish + English Windows).
#[cfg(windows)]
pub fn get_wifi_info() -> WifiInfo {
    use std::process::Command;
    let out = Command::new("netsh")
        .args(["wlan", "show", "interfaces"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    let Ok(output) = out else {
        return WifiInfo {
            connected: false,
            ssid: None,
            signal_percent: 0,
        };
    };

    let text = String::from_utf8_lossy(&output.stdout);
    let mut connected = false;
    let mut ssid = None;
    let mut signal = 0u8;

    for line in text.lines() {
        let trimmed = line.trim();
        let Some((k, v)) = trimmed.split_once(':') else {
            continue;
        };
        let key = k.trim().to_lowercase();
        let val = v.trim();

        if key == "state" || key == "estado" {
            let lv = val.to_lowercase();
            if lv.contains("connected") || lv.contains("conectado") {
                connected = true;
            }
        } else if key == "ssid" && !val.is_empty() {
            ssid = Some(val.to_string());
        } else if key == "signal" || key == "señal" || key == "senal" {
            if let Ok(pct) = val.trim_end_matches('%').trim().parse::<u8>() {
                signal = pct.min(100);
            }
        }
    }

    WifiInfo {
        connected: connected && ssid.is_some(),
        ssid,
        signal_percent: signal,
    }
}

#[cfg(not(windows))]
pub fn get_wifi_info() -> WifiInfo {
    WifiInfo {
        connected: true,
        ssid: Some("Wi-Fi".to_string()),
        signal_percent: 90,
    }
}

pub fn get_system_controls() -> SystemControlsState {
    let (volume_percent, is_muted) = get_audio_state();
    let (brightness_percent, brightness_supported) = get_brightness_state();
    let battery = crate::core::power::get_battery_info();
    let wifi = get_wifi_info();

    SystemControlsState {
        volume_percent,
        is_muted,
        brightness_percent,
        brightness_supported,
        battery,
        wifi,
    }
}

/// Safe power menu actions: suspend, restart, shutdown, or exit_to_explorer.
pub fn execute_power_action(action: &str, app: &AppHandle, state: &AppState) -> Result<String, String> {
    match action {
        "exit_to_explorer" => {
            exit_launcher_mode(app, state)?;
            Ok("Escritorio de Windows restaurado correctamente.".to_string())
        }
        "suspend" => {
            #[cfg(windows)]
            {
                use windows::Win32::System::Power::SetSuspendState;
                unsafe {
                    let _ = SetSuspendState(false, false, false);
                }
            }
            Ok("Equipo suspendido.".to_string())
        }
        "restart" => {
            let _ = crate::core::ram::restore_all_paused_services(state);
            #[cfg(windows)]
            {
                use std::process::Command;
                let _ = Command::new("shutdown")
                    .args(["/r", "/t", "1"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn();
            }
            Ok("Reiniciando Windows 11...".to_string())
        }
        "shutdown" => {
            let _ = crate::core::ram::restore_all_paused_services(state);
            #[cfg(windows)]
            {
                use std::process::Command;
                let _ = Command::new("shutdown")
                    .args(["/s", "/t", "1"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn();
            }
            Ok("Apagando Windows 11...".to_string())
        }
        _ => Err(format!("Acción de energía no reconocida: {action}")),
    }
}

/// Helper to return a default BatteryInfo on non-Windows.
pub fn fallback_battery() -> BatteryInfo {
    BatteryInfo {
        has_battery: true,
        is_ac_online: true,
        percent: 85,
        is_charging: false,
        remaining_minutes: None,
    }
}
