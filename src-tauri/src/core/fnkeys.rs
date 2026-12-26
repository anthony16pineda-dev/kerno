use tauri::AppHandle;

#[cfg(windows)]
use std::sync::atomic::Ordering;

#[cfg(windows)]
use std::sync::OnceLock;

#[cfg(windows)]
use tauri::Emitter;

#[cfg(windows)]
use crate::models::HardwareOsdEvent;

#[cfg(windows)]
use crate::state::EXPLORER_SUSPENDED_GLOBAL;

#[cfg(windows)]
static APP_HANDLE_CELL: OnceLock<AppHandle> = OnceLock::new();

#[cfg(windows)]
fn emit_osd(kind: &str, value: u8, muted: bool) {
    if let Some(app) = APP_HANDLE_CELL.get() {
        let _ = app.emit(
            "kerno-osd",
            HardwareOsdEvent {
                kind: kind.to_string(),
                value,
                muted,
            },
        );
    }
}

/// Starts a lightweight background Win32 message-pump thread that handles laptop hardware Fn keys
/// (Volume Up/Down/Mute via WH_KEYBOARD_LL + Screen Brightness Up/Down via HID Consumer Raw Input)
/// ONLY when explorer.exe is actually terminated (Extreme Mode). When explorer.exe is running
/// (including OEM-Compatible Hide Mode), all keys pass straight through untouched.
#[cfg(windows)]
pub fn spawn_hardware_key_listener(app: AppHandle) {
    let _ = APP_HANDLE_CELL.set(app);

    std::thread::spawn(|| {
        use std::sync::atomic::{AtomicU64, Ordering as AtomOrd};
        use std::time::{SystemTime, UNIX_EPOCH};
        use windows::core::w;
        use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
        use windows::Win32::System::LibraryLoader::GetModuleHandleW;
        use windows::Win32::UI::Input::KeyboardAndMouse::{
            VK_VOLUME_DOWN, VK_VOLUME_MUTE, VK_VOLUME_UP,
        };
        use windows::Win32::UI::Input::{
            GetRawInputData, RegisterRawInputDevices, HRAWINPUT, RAWINPUT, RAWINPUTDEVICE,
            RAWINPUTHEADER, RIDEV_INPUTSINK, RID_INPUT, RIM_TYPEHID,
        };
        use windows::Win32::UI::WindowsAndMessaging::{
            CallNextHookEx, CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW,
            RegisterClassW, SetWindowsHookExW, TranslateMessage, UnhookWindowsHookEx,
            HWND_MESSAGE, KBDLLHOOKSTRUCT, MSG, WH_KEYBOARD_LL, WINDOW_EX_STYLE, WINDOW_STYLE,
            WM_INPUT, WM_KEYDOWN, WM_SYSKEYDOWN, WNDCLASSW,
        };

        static LAST_BRIGHTNESS_MS: AtomicU64 = AtomicU64::new(0);

        fn now_ms() -> u64 {
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0)
        }

        unsafe extern "system" fn kb_hook_proc(
            code: i32,
            wparam: WPARAM,
            lparam: LPARAM,
        ) -> LRESULT {
            if code >= 0 && EXPLORER_SUSPENDED_GLOBAL.load(Ordering::Relaxed) {
                let msg = wparam.0 as u32;
                if msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN {
                    let kb = &*(lparam.0 as *const KBDLLHOOKSTRUCT);
                    let vk = kb.vkCode as u16;
                    if vk == VK_VOLUME_UP.0 {
                        std::thread::spawn(|| {
                            if let Ok((val, muted)) = crate::core::shell::step_system_volume(2) {
                                emit_osd("volume", val, muted);
                            }
                        });
                        return LRESULT(1);
                    } else if vk == VK_VOLUME_DOWN.0 {
                        std::thread::spawn(|| {
                            if let Ok((val, muted)) = crate::core::shell::step_system_volume(-2) {
                                emit_osd("volume", val, muted);
                            }
                        });
                        return LRESULT(1);
                    } else if vk == VK_VOLUME_MUTE.0 {
                        std::thread::spawn(|| {
                            if let Ok((val, muted)) = crate::core::shell::toggle_system_mute() {
                                emit_osd("volume", val, muted);
                            }
                        });
                        return LRESULT(1);
                    }
                }
            }
            CallNextHookEx(None, code, wparam, lparam)
        }

        unsafe extern "system" fn raw_wnd_proc(
            hwnd: HWND,
            msg: u32,
            wparam: WPARAM,
            lparam: LPARAM,
        ) -> LRESULT {
            if msg == WM_INPUT && EXPLORER_SUSPENDED_GLOBAL.load(Ordering::Relaxed) {
                let hraw = HRAWINPUT(lparam.0 as *mut _);
                let mut size: u32 = 0;
                let header_size = std::mem::size_of::<RAWINPUTHEADER>() as u32;
                let _ = GetRawInputData(hraw, RID_INPUT, None, &mut size, header_size);
                if size > 0 && size <= 4096 {
                    let mut buf = vec![0u8; size as usize];
                    let copied = GetRawInputData(
                        hraw,
                        RID_INPUT,
                        Some(buf.as_mut_ptr() as *mut _),
                        &mut size,
                        header_size,
                    );
                    if copied != u32::MAX && (copied as usize) >= std::mem::size_of::<RAWINPUTHEADER>() {
                        let raw = &*(buf.as_ptr() as *const RAWINPUT);
                        if raw.header.dwType == RIM_TYPEHID.0 {
                            let hid_count = raw.data.hid.dwCount as usize;
                            let hid_size = raw.data.hid.dwSizeHid as usize;
                            let payload_offset = std::mem::size_of::<RAWINPUTHEADER>() + 8;
                            let total_bytes = hid_count.saturating_mul(hid_size);
                            if payload_offset + total_bytes <= buf.len() && total_bytes >= 2 {
                                let report = &buf[payload_offset..payload_offset + total_bytes];
                                // USB HID Consumer Page (0x0C):
                                // 0x006F = Display Brightness Increment
                                // 0x0070 = Display Brightness Decrement
                                let mut delta: i16 = 0;
                                for win_pair in report.windows(2) {
                                    let usage = u16::from_le_bytes([win_pair[0], win_pair[1]]);
                                    if usage == 0x006F {
                                        delta = 5;
                                        break;
                                    } else if usage == 0x0070 {
                                        delta = -5;
                                        break;
                                    }
                                }
                                if delta != 0 {
                                    let now = now_ms();
                                    let prev = LAST_BRIGHTNESS_MS.load(AtomOrd::Relaxed);
                                    if now.saturating_sub(prev) >= 75 {
                                        LAST_BRIGHTNESS_MS.store(now, AtomOrd::Relaxed);
                                        std::thread::spawn(move || {
                                            if let Ok(val) =
                                                crate::core::shell::step_system_brightness(delta)
                                            {
                                                emit_osd("brightness", val, false);
                                            }
                                        });
                                    }
                                }
                            }
                        }
                    }
                }
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }

        unsafe {
            let hinstance = GetModuleHandleW(None).unwrap_or_default();
            let class_name = w!("KernoHidFnListenerClass");
            let wc = WNDCLASSW {
                lpfnWndProc: Some(raw_wnd_proc),
                hInstance: hinstance.into(),
                lpszClassName: class_name,
                ..Default::default()
            };
            let _ = RegisterClassW(&wc);

            let hwnd = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                class_name,
                w!("KernoFnKeys"),
                WINDOW_STYLE(0),
                0,
                0,
                0,
                0,
                HWND_MESSAGE,
                None,
                hinstance,
                None,
            );

            if let Ok(hw) = hwnd {
                // Register HID Consumer Control (UsagePage 0x0C, Usage 0x01) for hardware Brightness Fn keys
                let rid = RAWINPUTDEVICE {
                    usUsagePage: 0x0C,
                    usUsage: 0x01,
                    dwFlags: RIDEV_INPUTSINK,
                    hwndTarget: hw,
                };
                let _ = RegisterRawInputDevices(
                    &[rid],
                    std::mem::size_of::<RAWINPUTDEVICE>() as u32,
                );
            }

            let hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(kb_hook_proc), hinstance, 0).ok();

            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }

            if let Some(h) = hook {
                let _ = UnhookWindowsHookEx(h);
            }
        }
    });
}

#[cfg(not(windows))]
pub fn spawn_hardware_key_listener(_app: AppHandle) {}
