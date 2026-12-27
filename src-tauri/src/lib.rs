pub mod commands;
pub mod core;
pub mod models;
pub mod state;

use crate::state::AppState;
use std::sync::atomic::Ordering;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Manager, RunEvent};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

pub fn run() {
    // CLI escape hatch: `kerno.exe --restore-explorer` immediately revives explorer.exe and exits
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--restore-explorer") {
        let _ = core::shell::start_explorer();
        core::shell::show_explorer_shell();
        return;
    }

    let startup_shell_requested = args.iter().any(|a| a == "--startup-shell");

    // Always install panic hook so explorer.exe is guaranteed to recover on unexpected crash
    core::shell::install_explorer_panic_guard();

    let wake_shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Space);
    let files_shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyE);
    let emergency_shortcut = Shortcut::new(
        Some(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SHIFT),
        Code::KeyE,
    );

    let app_state = AppState::new();

    let app = tauri::Builder::default()
        .manage(app_state)
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(st) = app.try_state::<AppState>() {
                core::shell::recreate_or_show_main_window(app, &st, true);
            }
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    if shortcut == &emergency_shortcut {
                        core::shell::emergency_restore_explorer(app);
                    } else if shortcut == &wake_shortcut {
                        if let Some(st) = app.try_state::<AppState>() {
                            core::shell::recreate_or_show_main_window(app, &st, true);
                        }
                    } else if shortcut == &files_shortcut {
                        if let Some(st) = app.try_state::<AppState>() {
                            let _ = core::files::open_file_explorer_window(app, &st, None);
                        }
                    }
                })
                .build(),
        )
        .setup(move |app| {
            let handle = app.handle().clone();

            // Apply Windows 11 Dark Mode + Mica backdrop to initial window
            if let Some(win) = app.get_webview_window("main") {
                core::shell::apply_windows11_mica(&win);
            }

            // Register global hotkeys
            let _ = app.global_shortcut().register(wake_shortcut);
            let _ = app.global_shortcut().register(files_shortcut);
            let _ = app.global_shortcut().register(emergency_shortcut);

            // Start native laptop Fn hardware key listener (active only when explorer.exe is terminated)
            core::fnkeys::spawn_hardware_key_listener(handle.clone());

            // Build minimal safety Tray Icon
            let open_item = MenuItem::with_id(app, "open_kerno", "Abrir Kerno (Ctrl+Shift+Space)", true, None::<&str>)?;
            let files_item = MenuItem::with_id(app, "open_files", "Abrir Explorador de Archivos (Ctrl+Shift+E)", true, None::<&str>)?;
            let purge_item = MenuItem::with_id(app, "purge_ram", "Liberar RAM ahora", true, None::<&str>)?;
            let restore_item = MenuItem::with_id(app, "restore_explorer", "Restaurar escritorio Windows (Ctrl+Alt+Shift+E)", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit_kerno", "Salir de Kerno", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_item, &files_item, &purge_item, &restore_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .tooltip("Kerno — Launcher y Optimizador")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open_kerno" => {
                        if let Some(st) = app.try_state::<AppState>() {
                            core::shell::recreate_or_show_main_window(app, &st, true);
                        }
                    }
                    "open_files" => {
                        if let Some(st) = app.try_state::<AppState>() {
                            let _ = core::files::open_file_explorer_window(app, &st, None);
                        }
                    }
                    "purge_ram" => {
                        std::thread::spawn(|| {
                            let _ = core::ram::purge_ram_deep();
                        });
                    }
                    "restore_explorer" => {
                        core::shell::emergency_restore_explorer(app);
                    }
                    "quit_kerno" => {
                        core::shell::show_explorer_shell();
                        crate::state::EXPLORER_HIDDEN_GLOBAL.store(false, Ordering::SeqCst);
                        if let Some(st) = app.try_state::<AppState>() {
                            if st.is_explorer_suspended() {
                                let _ = core::shell::start_explorer();
                                st.set_explorer_suspended(false);
                            }
                            let _ = core::ram::restore_all_paused_services(&st);
                            st.ui_unloaded.store(false, Ordering::SeqCst);
                            st.launcher_mode_active.store(false, Ordering::SeqCst);
                        }
                        app.exit(0);
                    }
                    _ => {}
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app);

            // Safe Startup Shell Takeover: if started with --startup-shell AND Shift is NOT held
            if startup_shell_requested && !core::shell::is_shift_key_held() {
                let h = handle.clone();
                std::thread::spawn(move || {
                    // Brief grace wait so Windows logon desktop initializes cleanly
                    std::thread::sleep(std::time::Duration::from_millis(1200));
                    if !core::shell::is_shift_key_held() {
                        if let Some(st) = h.try_state::<AppState>() {
                            let _ = core::shell::enter_launcher_mode(&h, &st);
                        }
                    }
                });
            }

            // Lightweight background AC/Battery auto-switch loop (checks every 3 seconds, ~0% CPU)
            let power_handle = handle.clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(std::time::Duration::from_secs(3));
                if let Some(st) = power_handle.try_state::<AppState>() {
                    core::power::poll_and_auto_switch(&st);
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_system_metrics,
            commands::get_system_controls,
            commands::set_volume,
            commands::set_mute,
            commands::set_brightness,
            commands::get_shell_status,
            commands::enter_launcher_mode,
            commands::exit_launcher_mode,
            commands::set_ui_unload_enabled,
            commands::set_explorer_mode,
            commands::list_running_windows,
            commands::get_icon_for_path,
            commands::focus_window,
            commands::close_window,
            commands::execute_power_action,
            commands::scan_apps,
            commands::add_manual_app,
            commands::remove_manual_app,
            commands::update_app_profile,
            commands::launch_app,
            commands::get_ram_overview,
            commands::purge_ram,
            commands::list_startup_items,
            commands::toggle_startup_item,
            commands::list_services,
            commands::toggle_service,
            commands::restore_all_services,
            commands::scan_storage,
            commands::update_quick_clean_preset,
            commands::clean_storage,
            commands::run_quick_clean,
            commands::analyze_disk,
            commands::scan_duplicates,
            commands::delete_duplicates,
            commands::get_power_state,
            commands::update_power_config,
            commands::activate_power_profile,
            commands::clear_power_override,
            commands::get_safety_status,
            commands::install_elevated_task,
            commands::set_startup_shell,
            commands::create_restore_point,
            commands::list_snapshots,
            commands::create_snapshot,
            commands::restore_snapshot,
            commands::get_appearance,
            commands::update_appearance,
            commands::get_windows_wallpaper,
            commands::load_custom_wallpaper,
            commands::get_connectivity_state,
            commands::set_wifi_enabled,
            commands::scan_wifi_networks,
            commands::connect_wifi_network,
            commands::disconnect_wifi,
            commands::set_bluetooth_enabled,
            commands::toggle_bluetooth_device,
            commands::list_audio_output_devices,
            commands::set_default_audio_output,
            commands::open_windows_settings_uri,
            commands::get_desktop_state,
            commands::add_desktop_item,
            commands::add_desktop_paths,
            commands::remove_desktop_item,
            commands::rename_desktop_item,
            commands::reorder_desktop_items,
            commands::set_desktop_settings,
            commands::open_desktop_item,
            commands::get_desktop_item_properties,
            commands::open_file_explorer,
            commands::get_file_sidebar,
            commands::eject_removable_drive,
            commands::list_directory,
            commands::create_folder,
            commands::create_file,
            commands::rename_path,
            commands::check_paste_conflicts,
            commands::paste_files,
            commands::delete_paths_to_trash,
            commands::empty_recycle_bin,
            commands::open_path_default,
            commands::open_terminal_at,
        ])
        .build(tauri::generate_context!())
        .expect("Error construyendo la aplicación Tauri Kerno");

    app.run(|app_handle, event| match event {
        RunEvent::ExitRequested { api, .. } => {
            if let Some(st) = app_handle.try_state::<AppState>() {
                // Keep lightweight ~5 MB Rust watchdog alive when WebView2 is unloaded in Launcher Mode
                if st.ui_unloaded.load(Ordering::SeqCst) {
                    api.prevent_exit();
                } else {
                    if crate::state::EXPLORER_HIDDEN_GLOBAL.load(Ordering::SeqCst) {
                        core::shell::show_explorer_shell();
                        crate::state::EXPLORER_HIDDEN_GLOBAL.store(false, Ordering::SeqCst);
                    }
                    if st.is_explorer_suspended() {
                        let _ = core::shell::start_explorer();
                        st.set_explorer_suspended(false);
                    }
                }
            }
        }
        RunEvent::Exit => {
            if crate::state::EXPLORER_HIDDEN_GLOBAL.load(Ordering::SeqCst) {
                core::shell::show_explorer_shell();
                crate::state::EXPLORER_HIDDEN_GLOBAL.store(false, Ordering::SeqCst);
            }
            if let Some(st) = app_handle.try_state::<AppState>() {
                if st.is_explorer_suspended() {
                    let _ = core::shell::start_explorer();
                    st.set_explorer_suspended(false);
                }
            }
        }
        _ => {}
    });
}
