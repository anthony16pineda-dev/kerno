use crate::models::{
    AppearanceConfig, BatteryInfo, RunningWindow, ShellStatus, SystemControlsState, SystemMetrics,
    WallpaperInfo, WifiInfo,
};
use crate::state::{AppState, EXPLORER_HIDDEN_GLOBAL, EXPLORER_SUSPENDED_GLOBAL};
use base64::Engine;
use std::path::Path;
use std::sync::atomic::Ordering;
use sysinfo::{Disks, System};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Install a panic hook so if Kerno ever crashes while explorer.exe is stopped or hidden,
/// the Windows desktop & taskbar are restored immediately (never leaving a black screen).
pub fn install_explorer_panic_guard() {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        if EXPLORER_HIDDEN_GLOBAL.load(Ordering::SeqCst) {
            show_explorer_shell();
            EXPLORER_HIDDEN_GLOBAL.store(false, Ordering::SeqCst);
        }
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

/// Stops explorer.exe reliably on Windows 11 (22H2/23H2/24H2+) without modifying AutoRestartShell:
/// 1. Tries the graceful Shell_TrayWnd WM_USER + 436 message first.
/// 2. If Explorer ignores it (common on Windows 11 XAML taskbar or with open Explorer windows),
///    terminates each explorer.exe process with exit code 0 (`TerminateProcess(h, 0)`) so Winlogon
///    treats it as a clean intentional exit and does NOT auto-restart it.
/// 3. Falls back to `taskkill /F /IM explorer.exe` if any handle cannot be opened directly.
#[cfg(windows)]
pub fn stop_explorer_gracefully() -> Result<(), String> {
    use std::process::Command;
    use std::time::{Duration, Instant};
    use windows::core::w;
    use windows::Win32::Foundation::{CloseHandle, LPARAM, WPARAM};
    use windows::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, PostMessageW, WM_USER};

    if !is_explorer_running() {
        return Ok(());
    }

    // Stage 1: Graceful Exit Explorer message
    unsafe {
        if let Ok(tray_hwnd) = FindWindowW(w!("Shell_TrayWnd"), None) {
            if !tray_hwnd.0.is_null() {
                let _ = PostMessageW(tray_hwnd, WM_USER + 436, WPARAM(0), LPARAM(0));
            }
        }
    }

    let deadline_graceful = Instant::now() + Duration::from_millis(1200);
    while Instant::now() < deadline_graceful {
        if !is_explorer_running() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(100));
    }

    // Stage 2: Clean exit-code 0 termination of all explorer.exe PIDs (Winlogon won't auto-restart exit code 0)
    let mut sys = System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let pids: Vec<u32> = sys
        .processes()
        .iter()
        .filter(|(_, p)| p.name().to_string_lossy().eq_ignore_ascii_case("explorer.exe"))
        .map(|(pid, _)| pid.as_u32())
        .collect();

    for pid in pids {
        unsafe {
            if let Ok(handle) = OpenProcess(PROCESS_TERMINATE, false, pid) {
                let _ = TerminateProcess(handle, 0);
                let _ = CloseHandle(handle);
            }
        }
    }

    let deadline_term = Instant::now() + Duration::from_millis(900);
    while Instant::now() < deadline_term {
        if !is_explorer_running() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(100));
    }

    // Stage 3: Standard taskkill fallback
    let _ = Command::new("taskkill")
        .args(["/F", "/IM", "explorer.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    std::thread::sleep(Duration::from_millis(350));

    if is_explorer_running() {
        return Err(
            "Windows reinició explorer.exe automáticamente; Kerno activó el modo compatible ocultando la barra de tareas."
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

#[cfg(windows)]
fn set_explorer_windows_visible(show: bool) {
    use windows::core::w;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        FindWindowExW, FindWindowW, ShowWindow, SW_HIDE, SW_SHOW,
    };

    let cmd = if show { SW_SHOW } else { SW_HIDE };

    unsafe {
        for class_name in [w!("Shell_TrayWnd"), w!("Progman")] {
            if let Ok(hwnd) = FindWindowW(class_name, None) {
                if !hwnd.0.is_null() {
                    let _ = ShowWindow(hwnd, cmd);
                }
            }
        }
        // Hide/show every secondary monitor taskbar if present
        let mut prev = HWND::default();
        while let Ok(sec) = FindWindowExW(None, prev, w!("Shell_SecondaryTrayWnd"), None) {
            if sec.0.is_null() {
                break;
            }
            let _ = ShowWindow(sec, cmd);
            prev = sec;
        }
    }
}

/// Hides Windows Taskbar & Desktop windows without terminating explorer.exe,
/// and trims explorer.exe Working Set so RAM stays minimal while keeping 100% of
/// laptop OEM hardware Fn keys (keyboard backlight, brightness, volume, fan keys) working natively.
#[cfg(windows)]
pub fn hide_explorer_shell() {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::ProcessStatus::EmptyWorkingSet;
    use windows::Win32::System::Threading::{
        OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA,
    };

    set_explorer_windows_visible(false);

    // Trim explorer.exe Working Set to reclaim memory while keeping the shell/OEM bridge alive
    let mut sys = System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    for (pid, proc_info) in sys.processes() {
        if proc_info.name().to_string_lossy().eq_ignore_ascii_case("explorer.exe") {
            unsafe {
                if let Ok(handle) = OpenProcess(
                    PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_QUOTA,
                    false,
                    pid.as_u32(),
                ) {
                    let _ = EmptyWorkingSet(handle);
                    let _ = CloseHandle(handle);
                }
            }
        }
    }
}

#[cfg(not(windows))]
pub fn hide_explorer_shell() {}

/// Restores visibility of Windows Taskbar & Desktop windows immediately.
#[cfg(windows)]
pub fn show_explorer_shell() {
    set_explorer_windows_visible(true);
}

#[cfg(not(windows))]
pub fn show_explorer_shell() {}

pub fn set_explorer_mode(state: &AppState, mode: &str) -> Result<ShellStatus, String> {
    let normalized = if mode == "kill_explorer" {
        "kill_explorer"
    } else {
        "oem_compatible"
    };
    {
        let mut cfg = state
            .config
            .lock()
            .map_err(|_| "No se pudo bloquear la configuración.".to_string())?;
        cfg.explorer_mode = normalized.to_string();
    }
    state.save_config()?;
    Ok(get_shell_status(state))
}

pub fn enter_launcher_mode(app: &AppHandle, state: &AppState) -> Result<ShellStatus, String> {
    let mode = state
        .config
        .lock()
        .map(|c| c.explorer_mode.clone())
        .unwrap_or_else(|_| "oem_compatible".to_string());

    if mode == "kill_explorer" {
        if stop_explorer_gracefully().is_ok() {
            state.set_explorer_suspended(true);
            EXPLORER_HIDDEN_GLOBAL.store(false, Ordering::SeqCst);
        } else {
            // If Windows or a third-party shell manager forcibly respawned explorer.exe,
            // fall back cleanly to hiding the taskbar and trimming Explorer's RAM.
            hide_explorer_shell();
            EXPLORER_HIDDEN_GLOBAL.store(true, Ordering::SeqCst);
            state.set_explorer_suspended(false);
        }
    } else {
        // Ensure explorer.exe is running so OEM laptop Fn drivers (keyboard backlight, brightness, volume) stay 100% active
        let _ = start_explorer();
        hide_explorer_shell();
        EXPLORER_HIDDEN_GLOBAL.store(true, Ordering::SeqCst);
        state.set_explorer_suspended(false);
    }

    state.launcher_mode_active.store(true, Ordering::SeqCst);

    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_fullscreen(true);
        let _ = win.set_focus();
    }

    Ok(get_shell_status(state))
}

pub fn exit_launcher_mode(app: &AppHandle, state: &AppState) -> Result<ShellStatus, String> {
    let _ = start_explorer();
    show_explorer_shell();
    state.launcher_mode_active.store(false, Ordering::SeqCst);
    state.set_explorer_suspended(false);
    EXPLORER_HIDDEN_GLOBAL.store(false, Ordering::SeqCst);
    state.ui_unloaded.store(false, Ordering::SeqCst);

    // Ensure main window is visible and un-fullscreened
    recreate_or_show_main_window(app, state, false);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_fullscreen(false);
        let _ = win.set_focus();
    }

    Ok(get_shell_status(state))
}

/// Emergency hotkey handler (Ctrl+Alt+Shift+E): always restores explorer.exe & taskbar and wakes Kerno.
pub fn emergency_restore_explorer(app: &AppHandle) {
    let _ = start_explorer();
    show_explorer_shell();
    EXPLORER_SUSPENDED_GLOBAL.store(false, Ordering::SeqCst);
    EXPLORER_HIDDEN_GLOBAL.store(false, Ordering::SeqCst);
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
    let (ui_unload, startup_shell, explorer_mode) = cfg
        .map(|c| {
            (
                c.unload_ui_in_launcher_mode,
                c.startup_shell_enabled,
                c.explorer_mode.clone(),
            )
        })
        .unwrap_or_else(|| (true, false, "oem_compatible".to_string()));

    ShellStatus {
        launcher_mode_active: state.launcher_mode_active.load(Ordering::SeqCst),
        explorer_running: is_explorer_running(),
        explorer_mode,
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
fn resolve_process_exe_win32(pid: u32) -> Option<String> {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };

    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len)
            .is_ok();
        let _ = CloseHandle(h);
        if ok && len > 0 {
            Some(String::from_utf16_lossy(&buf[..len as usize]))
        } else {
            None
        }
    }
}

#[cfg(windows)]
pub fn list_running_windows(icon_ctx: &crate::core::icons::IconCacheCtx) -> Vec<RunningWindow> {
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
            let executable = proc_info
                .and_then(|p| p.exe())
                .map(|p| p.to_string_lossy().to_string())
                .filter(|s| !s.is_empty())
                .or_else(|| resolve_process_exe_win32(pid));
            let icon_data_url = crate::core::icons::extract_icon_for_window_ctx(
                icon_ctx,
                executable.as_deref(),
                &process_name,
                hwnd,
            );
            RunningWindow {
                hwnd,
                pid,
                title,
                process_name,
                memory_mb,
                executable,
                icon_data_url,
            }
        })
        .collect()
}

#[cfg(not(windows))]
pub fn list_running_windows(_icon_ctx: &crate::core::icons::IconCacheCtx) -> Vec<RunningWindow> {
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

pub fn step_system_volume(delta: i16) -> Result<(u8, bool), String> {
    let (current, _muted) = get_audio_state();
    let next = (current as i16 + delta).clamp(0, 100) as u8;
    let _ = set_system_mute(false);
    let applied = set_system_volume(next)?;
    Ok((applied, false))
}

pub fn toggle_system_mute() -> Result<(u8, bool), String> {
    let (current, muted) = get_audio_state();
    let next_muted = !muted;
    set_system_mute(next_muted)?;
    Ok((current, next_muted))
}

/// Native Win32 \\.\LCD DeviceIoControl brightness query/set (<1 ms latency, zero PowerShell lag).
#[cfg(windows)]
mod lcd_ioctl {
    use windows::core::w;
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::Storage::FileSystem::{
        CreateFileW, FILE_FLAGS_AND_ATTRIBUTES, FILE_GENERIC_READ, FILE_GENERIC_WRITE,
        FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
    };
    use windows::Win32::System::IO::DeviceIoControl;

    const IOCTL_VIDEO_QUERY_SUPPORTED_BRIGHTNESS: u32 = 0x0023_0494;
    const IOCTL_VIDEO_QUERY_DISPLAY_BRIGHTNESS: u32 = 0x0023_0498;
    const IOCTL_VIDEO_SET_DISPLAY_BRIGHTNESS: u32 = 0x0023_049C;

    #[repr(C)]
    #[derive(Default)]
    struct DisplayBrightness {
        uc_display_policy: u8,
        uc_ac_brightness: u8,
        uc_dc_brightness: u8,
    }

    unsafe fn open_lcd() -> Option<HANDLE> {
        CreateFileW(
            w!("\\\\.\\LCD"),
            (FILE_GENERIC_READ | FILE_GENERIC_WRITE).0,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            None,
            OPEN_EXISTING,
            FILE_FLAGS_AND_ATTRIBUTES(0),
            None,
        )
        .ok()
    }

    pub fn query_brightness() -> Option<u8> {
        unsafe {
            let h = open_lcd()?;
            let mut db = DisplayBrightness::default();
            let mut bytes_ret = 0u32;
            let ok = DeviceIoControl(
                h,
                IOCTL_VIDEO_QUERY_DISPLAY_BRIGHTNESS,
                None,
                0,
                Some(&mut db as *mut _ as *mut _),
                std::mem::size_of::<DisplayBrightness>() as u32,
                Some(&mut bytes_ret),
                None,
            )
            .is_ok();
            let _ = CloseHandle(h);
            if ok {
                let is_ac = crate::core::power::get_battery_info().is_ac_online;
                let val = if is_ac {
                    db.uc_ac_brightness
                } else {
                    db.uc_dc_brightness
                };
                Some(val.min(100))
            } else {
                None
            }
        }
    }

    pub fn set_brightness(target: u8) -> Option<u8> {
        unsafe {
            let h = open_lcd()?;
            // Snap to nearest hardware-supported level so panel drivers never reject intermediate values
            let mut levels = [0u8; 256];
            let mut len = 0u32;
            let mut chosen = target.min(100);
            if DeviceIoControl(
                h,
                IOCTL_VIDEO_QUERY_SUPPORTED_BRIGHTNESS,
                None,
                0,
                Some(levels.as_mut_ptr() as *mut _),
                levels.len() as u32,
                Some(&mut len),
                None,
            )
            .is_ok()
                && len > 0
            {
                let slice = &levels[..(len as usize).min(256)];
                if let Some(&nearest) = slice
                    .iter()
                    .min_by_key(|&&lvl| (lvl as i16 - chosen as i16).abs())
                {
                    chosen = nearest;
                }
            }

            let mut db = DisplayBrightness {
                uc_display_policy: 3, // DISPLAYPOLICY_BOTH (AC & DC)
                uc_ac_brightness: chosen,
                uc_dc_brightness: chosen,
            };
            let mut bytes_ret = 0u32;
            let ok = DeviceIoControl(
                h,
                IOCTL_VIDEO_SET_DISPLAY_BRIGHTNESS,
                Some(&mut db as *mut _ as *mut _),
                std::mem::size_of::<DisplayBrightness>() as u32,
                None,
                0,
                Some(&mut bytes_ret),
                None,
            )
            .is_ok();
            let _ = CloseHandle(h);
            if ok {
                Some(chosen)
            } else {
                None
            }
        }
    }
}

/// Reads internal laptop screen brightness (instant Win32 \\.\LCD IOCTL first, WMI fallback).
#[cfg(windows)]
fn get_brightness_state() -> (u8, bool) {
    if let Some(val) = lcd_ioctl::query_brightness() {
        return (val, true);
    }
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
    let clamped = percent.min(100);
    if let Some(applied) = lcd_ioctl::set_brightness(clamped) {
        return Ok(applied);
    }

    use std::process::Command;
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
        Err("El monitor actual no admite control de brillo.".to_string())
    }
}

#[cfg(not(windows))]
pub fn set_system_brightness(percent: u8) -> Result<u8, String> {
    Ok(percent.min(100))
}

pub fn step_system_brightness(delta: i16) -> Result<u8, String> {
    let (current, supported) = get_brightness_state();
    if !supported {
        return Err("Control de brillo no admitido en este monitor.".to_string());
    }
    let next = (current as i16 + delta).clamp(0, 100) as u8;
    set_system_brightness(next)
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
    let bluetooth_enabled = crate::core::connectivity::is_bluetooth_enabled_fast();
    let active_audio_device = crate::core::connectivity::list_audio_output_devices()
        .into_iter()
        .find(|d| d.is_default)
        .map(|d| d.name);

    SystemControlsState {
        volume_percent,
        is_muted,
        brightness_percent,
        brightness_supported,
        battery,
        wifi,
        bluetooth_enabled,
        active_audio_device,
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

#[cfg(windows)]
pub fn apply_window_theme(window: &tauri::WebviewWindow, is_dark: bool) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE};
    if let Ok(hwnd_raw) = window.hwnd() {
        let hwnd = HWND(hwnd_raw.0);
        let dark: i32 = if is_dark { 1 } else { 0 };
        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_USE_IMMERSIVE_DARK_MODE,
                &dark as *const _ as *const _,
                std::mem::size_of::<i32>() as u32,
            );
        }
    }
}

#[cfg(not(windows))]
pub fn apply_window_theme(_window: &tauri::WebviewWindow, _is_dark: bool) {}

fn detect_image_mime(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
        "image/png"
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        "image/jpeg"
    } else if bytes.starts_with(b"RIFF") && bytes.len() > 12 && &bytes[8..12] == b"WEBP" {
        "image/webp"
    } else if bytes.starts_with(b"BM") {
        "image/bmp"
    } else {
        "image/jpeg"
    }
}

pub fn encode_image_as_data_url(path: &Path, max_bytes: usize) -> Option<String> {
    let meta = std::fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() == 0 || meta.len() as usize > max_bytes {
        return None;
    }
    let bytes = std::fs::read(path).ok()?;
    let mime = detect_image_mime(&bytes);
    let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
    Some(format!("data:{mime};base64,{b64}"))
}

/// Reads the user's current Windows 11 desktop wallpaper from HKCU\Control Panel\Desktop\WallPaper
/// (or %APPDATA%\Microsoft\Windows\Themes\TranscodedWallpaper as fallback).
#[cfg(windows)]
pub fn get_windows_wallpaper() -> WallpaperInfo {
    use std::path::PathBuf;
    use std::process::Command;

    let mut candidates: Vec<PathBuf> = Vec::new();

    // Query registry WallPaper path via PowerShell (clean UTF-8 safe)
    if let Ok(out) = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "(Get-ItemProperty 'HKCU:\\Control Panel\\Desktop' -Name WallPaper -ErrorAction SilentlyContinue).WallPaper",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        let p = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if !p.is_empty() {
            candidates.push(PathBuf::from(p));
        }
    }

    if let Ok(appdata) = std::env::var("APPDATA") {
        candidates.push(
            PathBuf::from(appdata).join(r"Microsoft\Windows\Themes\TranscodedWallpaper"),
        );
    }

    for path in candidates {
        if let Some(url) = encode_image_as_data_url(&path, 20 * 1024 * 1024) {
            return WallpaperInfo {
                data_url: Some(url),
                source_path: Some(path.to_string_lossy().to_string()),
            };
        }
    }

    WallpaperInfo {
        data_url: None,
        source_path: None,
    }
}

#[cfg(not(windows))]
pub fn get_windows_wallpaper() -> WallpaperInfo {
    WallpaperInfo {
        data_url: None,
        source_path: None,
    }
}

pub fn load_custom_wallpaper(path: &str) -> Result<WallpaperInfo, String> {
    let p = Path::new(path);
    let url = encode_image_as_data_url(p, 24 * 1024 * 1024).ok_or_else(|| {
        "No se pudo leer la imagen seleccionada (verifica que sea PNG, JPG o WebP menor a 24 MB)."
            .to_string()
    })?;
    Ok(WallpaperInfo {
        data_url: Some(url),
        source_path: Some(path.to_string()),
    })
}

pub fn get_appearance(state: &AppState) -> AppearanceConfig {
    state
        .config
        .lock()
        .map(|c| c.appearance.clone())
        .unwrap_or_default()
}

pub fn update_appearance(
    app: &AppHandle,
    state: &AppState,
    appearance: AppearanceConfig,
) -> Result<AppearanceConfig, String> {
    let is_dark = appearance.theme != "light";
    {
        let mut cfg = state
            .config
            .lock()
            .map_err(|_| "No se pudo bloquear la configuración.".to_string())?;
        cfg.appearance = appearance.clone();
    }
    state.save_config()?;

    for (_label, win) in app.webview_windows() {
        apply_window_theme(&win, is_dark);
    }
    let _ = tauri::Emitter::emit(app, "kerno-appearance-changed", &appearance);

    Ok(appearance)
}

