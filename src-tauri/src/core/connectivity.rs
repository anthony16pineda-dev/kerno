use crate::models::{
    AudioOutputDevice, BluetoothDevice, BluetoothState, ConnectivityState, WifiNetwork, WifiState,
};

#[cfg(windows)]
mod win_conn {
    use super::*;
    use std::collections::{HashMap, HashSet};
    use std::ffi::{c_void, OsStr};
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    use uuid::Uuid;
    use windows::core::{GUID, HRESULT, PCWSTR};
    use windows::Devices::Radios::{Radio, RadioKind, RadioState};
    use windows::Win32::Devices::Bluetooth::{
        BluetoothFindDeviceClose, BluetoothFindFirstDevice, BluetoothFindNextDevice,
        BLUETOOTH_DEVICE_INFO, BLUETOOTH_DEVICE_SEARCH_PARAMS,
    };
    use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
    use windows::Win32::Foundation::{HANDLE, S_FALSE, S_OK};
    use windows::Win32::Media::Audio::{
        eCommunications, eConsole, eMultimedia, eRender, IMMDeviceEnumerator, MMDeviceEnumerator,
        DEVICE_STATE_ACTIVE, ERole,
    };
    use windows::Win32::NetworkManagement::WiFi::{
        WlanCloseHandle, WlanDisconnect, WlanEnumInterfaces, WlanFreeMemory,
        WlanGetAvailableNetworkList, WlanOpenHandle, WlanScan, WLAN_AVAILABLE_NETWORK_CONNECTED,
        WLAN_AVAILABLE_NETWORK_HAS_PROFILE, WLAN_AVAILABLE_NETWORK_LIST,
        WLAN_INTERFACE_INFO_LIST,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_MULTITHREADED, STGM_READ,
    };
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    fn to_wide_null(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(Some(0)).collect()
    }

    fn xml_escape(input: &str) -> String {
        let mut out = String::with_capacity(input.len());
        for ch in input.chars() {
            match ch {
                '&' => out.push_str("&amp;"),
                '<' => out.push_str("&lt;"),
                '>' => out.push_str("&gt;"),
                '"' => out.push_str("&quot;"),
                '\'' => out.push_str("&apos;"),
                _ => out.push(ch),
            }
        }
        out
    }

    struct ComGuard {
        should_uninit: bool,
    }

    impl ComGuard {
        fn init_mta() -> Self {
            let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
            Self {
                should_uninit: hr == S_OK || hr == S_FALSE,
            }
        }
    }

    impl Drop for ComGuard {
        fn drop(&mut self) {
            if self.should_uninit {
                unsafe { CoUninitialize() };
            }
        }
    }

    // --- WinRT Radios (Wi-Fi & Bluetooth hardware toggle) ---

    pub fn get_radio_state(target: RadioKind) -> (bool, bool) {
        let _com = ComGuard::init_mta();
        let Ok(op) = Radio::GetRadiosAsync() else {
            return (false, false);
        };
        let Ok(radios) = op.get() else {
            return (false, false);
        };
        let mut available = false;
        let mut enabled = false;
        if let Ok(size) = radios.Size() {
            for i in 0..size {
                if let Ok(radio) = radios.GetAt(i) {
                    if radio.Kind().ok() == Some(target) {
                        available = true;
                        if radio.State().ok() == Some(RadioState::On) {
                            enabled = true;
                        }
                    }
                }
            }
        }
        (available, enabled)
    }

    fn set_radio_enabled(target: RadioKind, enable: bool) -> Result<(), String> {
        let _com = ComGuard::init_mta();
        let radios = Radio::GetRadiosAsync()
            .map_err(|e| format!("No se pudo consultar radios de Windows: {e}"))?
            .get()
            .map_err(|e| format!("Error esperando lista de radios: {e}"))?;

        let desired = if enable {
            RadioState::On
        } else {
            RadioState::Off
        };
        let size = radios.Size().map_err(|e| e.to_string())?;
        let mut found = false;

        for i in 0..size {
            if let Ok(radio) = radios.GetAt(i) {
                if radio.Kind().ok() == Some(target) {
                    found = true;
                    radio
                        .SetStateAsync(desired)
                        .map_err(|e| format!("Error cambiando estado de radio: {e}"))?
                        .get()
                        .map_err(|e| format!("No se pudo aplicar estado de radio: {e}"))?;
                }
            }
        }

        if found {
            Ok(())
        } else {
            Err("No se encontró el adaptador inalámbrico en el equipo.".to_string())
        }
    }

    // --- Wi-Fi ---

    fn read_wifi_interface_name() -> Option<String> {
        let out = Command::new("netsh")
            .args(["wlan", "show", "interfaces"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .ok()?;
        let text = String::from_utf8_lossy(&out.stdout);
        for line in text.lines() {
            let trimmed = line.trim();
            if let Some((k, v)) = trimmed.split_once(':') {
                let kl = k.trim().to_lowercase();
                if kl == "name" || kl == "nombre" {
                    let val = v.trim();
                    if !val.is_empty() {
                        return Some(val.to_string());
                    }
                }
            }
        }
        None
    }

    pub fn get_wifi_state() -> WifiState {
        let (radio_avail, radio_enabled) = get_radio_state(RadioKind::WiFi);
        let info = crate::core::shell::get_wifi_info();
        let interface_name = read_wifi_interface_name();
        let available = radio_avail || interface_name.is_some();
        let enabled = if radio_avail {
            radio_enabled
        } else {
            info.connected || interface_name.is_some()
        };

        WifiState {
            available,
            enabled,
            connected: info.connected,
            ssid: info.ssid,
            signal_percent: info.signal_percent,
            interface_name,
        }
    }

    pub fn set_wifi_enabled(enabled: bool) -> Result<WifiState, String> {
        if set_radio_enabled(RadioKind::WiFi, enabled).is_err() {
            // Fallback via netsh interface toggle with CREATE_NO_WINDOW
            let iface = read_wifi_interface_name().unwrap_or_else(|| "Wi-Fi".to_string());
            let admin = if enabled { "enabled" } else { "disabled" };
            let out = Command::new("netsh")
                .args([
                    "interface",
                    "set",
                    "interface",
                    &format!("name={iface}"),
                    &format!("admin={admin}"),
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Error controlando adaptador Wi-Fi: {e}"))?;
            if !out.status.success() {
                return Err(
                    "No se pudo cambiar el estado del Wi-Fi (verifica permisos o adaptador)."
                        .to_string(),
                );
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(600));
        Ok(get_wifi_state())
    }

    fn known_wifi_profiles() -> HashSet<String> {
        let mut set = HashSet::new();
        let Ok(out) = Command::new("netsh")
            .args(["wlan", "show", "profiles"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        else {
            return set;
        };
        let text = String::from_utf8_lossy(&out.stdout);
        for line in text.lines() {
            let trimmed = line.trim();
            if let Some((k, v)) = trimmed.split_once(':') {
                let kl = k.trim().to_lowercase();
                if kl.contains("profile") || kl.contains("perfil") {
                    let name = v.trim();
                    if !name.is_empty() {
                        set.insert(name.to_lowercase());
                    }
                }
            }
        }
        set
    }

    fn scan_wifi_native_wlanapi(known: &HashSet<String>) -> Option<Vec<WifiNetwork>> {
        unsafe {
            let mut negotiated = 0u32;
            let mut handle = HANDLE::default();
            if WlanOpenHandle(2, None, &mut negotiated, &mut handle) != 0 {
                return None;
            }

            let mut iface_list_ptr: *mut WLAN_INTERFACE_INFO_LIST = std::ptr::null_mut();
            let mut result_map: HashMap<String, WifiNetwork> = HashMap::new();

            if WlanEnumInterfaces(handle, None, &mut iface_list_ptr) == 0 && !iface_list_ptr.is_null()
            {
                let count = (*iface_list_ptr).dwNumberOfItems as usize;
                let base_iface = (*iface_list_ptr).InterfaceInfo.as_ptr();

                for i in 0..count {
                    let iface = &*base_iface.add(i);
                    let guid = &iface.InterfaceGuid;
                    let _ = WlanScan(handle, guid, None, None, None);

                    let mut net_list_ptr: *mut WLAN_AVAILABLE_NETWORK_LIST = std::ptr::null_mut();
                    if WlanGetAvailableNetworkList(handle, guid, 0, None, &mut net_list_ptr) == 0
                        && !net_list_ptr.is_null()
                    {
                        let ncount = (*net_list_ptr).dwNumberOfItems as usize;
                        let nbase = (*net_list_ptr).Network.as_ptr();
                        for j in 0..ncount {
                            let net = &*nbase.add(j);
                            let slen = net.dot11Ssid.uSSIDLength as usize;
                            if slen == 0 || slen > 32 {
                                continue;
                            }
                            let ssid = String::from_utf8_lossy(&net.dot11Ssid.ucSSID[..slen])
                                .trim()
                                .to_string();
                            if ssid.is_empty() {
                                continue;
                            }
                            let signal = net.wlanSignalQuality.min(100) as u8;
                            let secured = net.bSecurityEnabled.as_bool();
                            let connected = (net.dwFlags & WLAN_AVAILABLE_NETWORK_CONNECTED) != 0;
                            let has_profile = (net.dwFlags & WLAN_AVAILABLE_NETWORK_HAS_PROFILE) != 0
                                || known.contains(&ssid.to_lowercase());
                            let auth = if secured { "WPA2/WPA3" } else { "Abierta" }.to_string();

                            let entry = result_map.entry(ssid.to_lowercase()).or_insert(WifiNetwork {
                                ssid: ssid.clone(),
                                signal_percent: signal,
                                secured,
                                connected,
                                known: has_profile,
                                auth: auth.clone(),
                            });
                            if signal > entry.signal_percent {
                                entry.signal_percent = signal;
                            }
                            entry.connected |= connected;
                            entry.known |= has_profile;
                        }
                        WlanFreeMemory(net_list_ptr as *const c_void);
                    }
                }
                WlanFreeMemory(iface_list_ptr as *const c_void);
            }

            let _ = WlanCloseHandle(handle, None);
            if result_map.is_empty() {
                None
            } else {
                Some(result_map.into_values().collect())
            }
        }
    }

    fn scan_wifi_netsh_fallback(known: &HashSet<String>, current_ssid: Option<&str>) -> Vec<WifiNetwork> {
        let Ok(out) = Command::new("netsh")
            .args(["wlan", "show", "networks", "mode=bssid"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        else {
            return Vec::new();
        };
        let text = String::from_utf8_lossy(&out.stdout);
        let mut map: HashMap<String, WifiNetwork> = HashMap::new();
        let mut cur_ssid = String::new();
        let mut cur_auth = "WPA2".to_string();
        let mut cur_secured = true;

        for line in text.lines() {
            let trimmed = line.trim();
            let Some((k, v)) = trimmed.split_once(':') else {
                continue;
            };
            let key = k.trim().to_lowercase();
            let val = v.trim();
            if key.starts_with("ssid ") {
                cur_ssid = val.to_string();
                cur_auth = "WPA2".to_string();
                cur_secured = true;
            } else if key.contains("authentication") || key.contains("autenticación") || key.contains("autenticacion") {
                cur_auth = val.to_string();
                let lv = val.to_lowercase();
                cur_secured = !(lv.contains("open") || lv.contains("abierta"));
            } else if (key == "signal" || key == "señal" || key == "senal") && !cur_ssid.is_empty() {
                let pct = val.trim_end_matches('%').trim().parse::<u8>().unwrap_or(50).min(100);
                let connected = current_ssid
                    .map(|c| c.eq_ignore_ascii_case(&cur_ssid))
                    .unwrap_or(false);
                let is_known = known.contains(&cur_ssid.to_lowercase());
                let entry = map.entry(cur_ssid.to_lowercase()).or_insert(WifiNetwork {
                    ssid: cur_ssid.clone(),
                    signal_percent: pct,
                    secured: cur_secured,
                    connected,
                    known: is_known,
                    auth: cur_auth.clone(),
                });
                if pct > entry.signal_percent {
                    entry.signal_percent = pct;
                }
            }
        }

        map.into_values().collect()
    }

    pub fn scan_wifi_networks() -> Result<Vec<WifiNetwork>, String> {
        let state = get_wifi_state();
        if !state.enabled {
            return Ok(Vec::new());
        }
        let known = known_wifi_profiles();
        let mut list = scan_wifi_native_wlanapi(&known)
            .unwrap_or_else(|| scan_wifi_netsh_fallback(&known, state.ssid.as_deref()));

        if let Some(ref cur) = state.ssid {
            for net in &mut list {
                if net.ssid.eq_ignore_ascii_case(cur) {
                    net.connected = true;
                    net.known = true;
                }
            }
        }

        list.sort_by(|a, b| {
            b.connected
                .cmp(&a.connected)
                .then_with(|| b.known.cmp(&a.known))
                .then_with(|| b.signal_percent.cmp(&a.signal_percent))
                .then_with(|| a.ssid.to_lowercase().cmp(&b.ssid.to_lowercase()))
        });
        Ok(list)
    }

    pub fn connect_wifi_network(ssid: &str, password: Option<&str>) -> Result<WifiState, String> {
        let clean_ssid = ssid.trim();
        if clean_ssid.is_empty() {
            return Err("Nombre de red (SSID) no válido.".to_string());
        }
        let known = known_wifi_profiles();
        let has_profile = known.contains(&clean_ssid.to_lowercase());
        let pwd = password.unwrap_or("").trim();

        if !pwd.is_empty() || !has_profile {
            let ssid_xml = xml_escape(clean_ssid);
            let security_xml = if pwd.is_empty() {
                r#"<authEncryption>
                <authentication>open</authentication>
                <encryption>none</encryption>
                <useOneX>false</useOneX>
            </authEncryption>"#
                    .to_string()
            } else {
                let pwd_xml = xml_escape(pwd);
                format!(
                    r#"<authEncryption>
                <authentication>WPA2PSK</authentication>
                <encryption>AES</encryption>
                <useOneX>false</useOneX>
            </authEncryption>
            <sharedKey>
                <keyType>passPhrase</keyType>
                <protected>false</protected>
                <keyMaterial>{pwd_xml}</keyMaterial>
            </sharedKey>"#
                )
            };

            let profile_xml = format!(
                r#"<?xml version="1.0"?>
<WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1">
    <name>{ssid_xml}</name>
    <SSIDConfig>
        <SSID>
            <name>{ssid_xml}</name>
        </SSID>
    </SSIDConfig>
    <connectionType>ESS</connectionType>
    <connectionMode>auto</connectionMode>
    <MSM>
        <security>
            {security_xml}
        </security>
    </MSM>
</WLANProfile>"#
            );

            let tmp_path = std::env::temp_dir().join(format!("kerno_wifi_{}.xml", Uuid::new_v4().simple()));
            std::fs::write(&tmp_path, profile_xml)
                .map_err(|e| format!("No se pudo preparar el perfil Wi-Fi: {e}"))?;

            let add_out = Command::new("netsh")
                .args([
                    "wlan",
                    "add",
                    "profile",
                    &format!("filename={}", tmp_path.to_string_lossy()),
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
            let _ = std::fs::remove_file(&tmp_path);

            let add_res = add_out.map_err(|e| format!("Error ejecutando netsh: {e}"))?;
            if !add_res.status.success() {
                return Err("No se pudo guardar el perfil de red Wi-Fi (revisa la contraseña).".to_string());
            }
        }

        let conn_out = Command::new("netsh")
            .args(["wlan", "connect", &format!("name={clean_ssid}")])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Error conectando a Wi-Fi: {e}"))?;

        if !conn_out.status.success() {
            return Err(format!("No se pudo conectar a «{clean_ssid}»."));
        }

        std::thread::sleep(std::time::Duration::from_millis(1200));
        Ok(get_wifi_state())
    }

    pub fn disconnect_wifi() -> Result<WifiState, String> {
        let mut native_ok = false;
        unsafe {
            let mut negotiated = 0u32;
            let mut handle = HANDLE::default();
            if WlanOpenHandle(2, None, &mut negotiated, &mut handle) == 0 {
                let mut iface_list_ptr: *mut WLAN_INTERFACE_INFO_LIST = std::ptr::null_mut();
                if WlanEnumInterfaces(handle, None, &mut iface_list_ptr) == 0
                    && !iface_list_ptr.is_null()
                {
                    let count = (*iface_list_ptr).dwNumberOfItems as usize;
                    let base = (*iface_list_ptr).InterfaceInfo.as_ptr();
                    for i in 0..count {
                        let iface = &*base.add(i);
                        if WlanDisconnect(handle, &iface.InterfaceGuid, None) == 0 {
                            native_ok = true;
                        }
                    }
                    WlanFreeMemory(iface_list_ptr as *const c_void);
                }
                let _ = WlanCloseHandle(handle, None);
            }
        }

        if !native_ok {
            let _ = Command::new("netsh")
                .args(["wlan", "disconnect"])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
        }
        std::thread::sleep(std::time::Duration::from_millis(450));
        Ok(get_wifi_state())
    }

    // --- Bluetooth ---

    fn classify_bt_class(cod: u32, name: &str) -> String {
        let major = (cod >> 8) & 0x1F;
        let ln = name.to_lowercase();
        if major == 4
            || ln.contains("wh-1000")
            || ln.contains("airpods")
            || ln.contains("buds")
            || ln.contains("headphone")
            || ln.contains("audifon")
            || ln.contains("audífon")
            || ln.contains("speaker")
            || ln.contains("bose")
            || ln.contains("jbl")
        {
            return "audio".to_string();
        }
        if major == 2 || ln.contains("iphone") || ln.contains("galaxy") || ln.contains("pixel") || ln.contains("phone") {
            return "phone".to_string();
        }
        if ln.contains("xbox") || ln.contains("dualsense") || ln.contains("gamepad") || ln.contains("controller") || ln.contains("mando") {
            return "gamepad".to_string();
        }
        if major == 5 || ln.contains("mouse") || ln.contains("mx ") || ln.contains("keyboard") || ln.contains("teclado") || ln.contains("keychron") {
            return "input".to_string();
        }
        "other".to_string()
    }

    fn query_bt_battery_map() -> HashMap<String, u8> {
        let mut map = HashMap::new();
        let script = r#"
Get-PnpDevice -Class Bluetooth -ErrorAction SilentlyContinue | ForEach-Object {
  $prop = Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2' -ErrorAction SilentlyContinue
  if ($prop -and $null -ne $prop.Data) {
    [PSCustomObject]@{ Name = $_.FriendlyName; Battery = [int]$prop.Data }
  }
} | ConvertTo-Json -Compress
"#;
        let Ok(out) = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        else {
            return map;
        };
        let raw = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if raw.is_empty() {
            return map;
        }
        let parsed: Option<Vec<serde_json::Value>> = if raw.starts_with('[') {
            serde_json::from_str(&raw).ok()
        } else {
            serde_json::from_str::<serde_json::Value>(&raw)
                .ok()
                .map(|v| vec![v])
        };
        if let Some(items) = parsed {
            for item in items {
                if let (Some(name), Some(bat)) = (
                    item.get("Name").and_then(|v| v.as_str()),
                    item.get("Battery").and_then(|v| v.as_u64()),
                ) {
                    if bat <= 100 {
                        map.insert(name.trim().to_lowercase(), bat as u8);
                    }
                }
            }
        }
        map
    }

    fn format_bt_address(raw: u64) -> String {
        let bytes = raw.to_be_bytes();
        format!(
            "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
            bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7]
        )
    }

    pub fn get_bluetooth_state() -> BluetoothState {
        let (available, enabled) = get_radio_state(RadioKind::Bluetooth);
        let mut devices = Vec::new();
        let battery_map = if enabled {
            query_bt_battery_map()
        } else {
            HashMap::new()
        };

        unsafe {
            let params = BLUETOOTH_DEVICE_SEARCH_PARAMS {
                dwSize: std::mem::size_of::<BLUETOOTH_DEVICE_SEARCH_PARAMS>() as u32,
                fReturnAuthenticated: true.into(),
                fReturnRemembered: true.into(),
                fReturnUnknown: false.into(),
                fReturnConnected: true.into(),
                fIssueInquiry: false.into(),
                cTimeoutMultiplier: 0,
                hRadio: HANDLE::default(),
            };
            let mut info = BLUETOOTH_DEVICE_INFO {
                dwSize: std::mem::size_of::<BLUETOOTH_DEVICE_INFO>() as u32,
                ..Default::default()
            };

            if let Ok(find_handle) = BluetoothFindFirstDevice(&params, &mut info) {
                loop {
                    let len = info
                        .szName
                        .iter()
                        .position(|&c| c == 0)
                        .unwrap_or(info.szName.len());
                    let name = String::from_utf16_lossy(&info.szName[..len]).trim().to_string();
                    let raw_addr = info.Address.Anonymous.ullLong;
                    let address = format_bt_address(raw_addr);
                    if !name.is_empty() {
                        let battery_percent = battery_map.get(&name.to_lowercase()).copied().or_else(|| {
                            battery_map
                                .iter()
                                .find(|(k, _)| k.contains(&name.to_lowercase()) || name.to_lowercase().contains(*k))
                                .map(|(_, v)| *v)
                        });
                        devices.push(BluetoothDevice {
                            id: format!("bt_{}", address.replace(':', "")),
                            name: name.clone(),
                            address,
                            device_type: classify_bt_class(info.ulClassofDevice, &name),
                            connected: info.fConnected.as_bool(),
                            paired: info.fRemembered.as_bool() || info.fAuthenticated.as_bool(),
                            battery_percent,
                        });
                    }
                    if BluetoothFindNextDevice(find_handle, &mut info).is_err() {
                        break;
                    }
                }
                let _ = BluetoothFindDeviceClose(find_handle);
            }
        }

        devices.sort_by(|a, b| {
            b.connected
                .cmp(&a.connected)
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });

        BluetoothState {
            available: available || !devices.is_empty(),
            enabled,
            devices,
        }
    }

    pub fn set_bluetooth_enabled(enabled: bool) -> Result<BluetoothState, String> {
        set_radio_enabled(RadioKind::Bluetooth, enabled)?;
        std::thread::sleep(std::time::Duration::from_millis(500));
        Ok(get_bluetooth_state())
    }

    pub fn toggle_bluetooth_device(address: &str, connect: bool) -> Result<BluetoothState, String> {
        let clean_mac = address.replace([':', '-'], "").to_uppercase();
        if clean_mac.len() != 12 {
            return Err("Dirección Bluetooth no válida.".to_string());
        }
        // Toggle Bluetooth PnP endpoint safely with CREATE_NO_WINDOW
        let action_cmd = if connect {
            "Enable-PnpDevice -Confirm:$false -ErrorAction SilentlyContinue"
        } else {
            "Disable-PnpDevice -Confirm:$false -ErrorAction SilentlyContinue"
        };
        let script = format!(
            "$devs = Get-PnpDevice -Class Bluetooth -ErrorAction SilentlyContinue | Where-Object {{ $_.InstanceId -like '*{clean_mac}*' }}; if ($devs) {{ $devs | {action_cmd}; 'OK' }} else {{ 'MISSING' }}"
        );
        let out = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Error gestionando dispositivo Bluetooth: {e}"))?;
        let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if text.contains("MISSING") {
            return Err("Windows requiere gestionar este dispositivo desde Configuración de Bluetooth.".to_string());
        }
        std::thread::sleep(std::time::Duration::from_millis(600));
        Ok(get_bluetooth_state())
    }

    // --- Audio Output Selector (Core Audio + IPolicyConfig) ---

    fn classify_audio_device(name: &str) -> String {
        let ln = name.to_lowercase();
        if ln.contains("headphone")
            || ln.contains("headset")
            || ln.contains("audífon")
            || ln.contains("audifon")
            || ln.contains("auricular")
            || ln.contains("airpods")
            || ln.contains("buds")
            || ln.contains("wh-")
            || ln.contains("hands-free")
            || ln.contains("bluetooth")
        {
            return "headphones".to_string();
        }
        if ln.contains("hdmi") || ln.contains("displayport") || ln.contains("nvidia") || ln.contains("amd high definition") || ln.contains("monitor") || ln.contains("lg ") || ln.contains("samsung") {
            return "hdmi".to_string();
        }
        if ln.contains("usb") {
            return "usb".to_string();
        }
        "speakers".to_string()
    }

    pub fn list_audio_output_devices() -> Vec<AudioOutputDevice> {
        let _com = ComGuard::init_mta();
        let mut out = Vec::new();
        unsafe {
            let Ok(enumerator): windows::core::Result<IMMDeviceEnumerator> =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
            else {
                return out;
            };

            let default_id = enumerator
                .GetDefaultAudioEndpoint(eRender, eConsole)
                .ok()
                .and_then(|d| d.GetId().ok())
                .map(|pw| {
                    let s = pw.to_string().unwrap_or_default();
                    CoTaskMemFree(Some(pw.as_ptr() as *const c_void));
                    s
                })
                .unwrap_or_default();

            let Ok(collection) = enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) else {
                return out;
            };
            let count = collection.GetCount().unwrap_or(0);
            for i in 0..count {
                let Ok(device) = collection.Item(i) else {
                    continue;
                };
                let Ok(id_pw) = device.GetId() else {
                    continue;
                };
                let id = id_pw.to_string().unwrap_or_default();
                CoTaskMemFree(Some(id_pw.as_ptr() as *const c_void));

                let friendly_name = device
                    .OpenPropertyStore(STGM_READ)
                    .ok()
                    .and_then(|store| store.GetValue(&PKEY_Device_FriendlyName).ok())
                    .map(|prop| prop.to_string())
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| "Salida de audio".to_string());

                let is_default = !default_id.is_empty() && id == default_id;
                out.push(AudioOutputDevice {
                    id,
                    device_type: classify_audio_device(&friendly_name),
                    name: friendly_name,
                    is_default,
                });
            }
        }
        out.sort_by(|a, b| b.is_default.cmp(&a.is_default).then_with(|| a.name.cmp(&b.name)));
        out
    }

    pub fn set_default_audio_output(device_id: &str) -> Result<Vec<AudioOutputDevice>, String> {
        const CLSID_POLICY_CONFIG_CLIENT: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);
        const IID_IPOLICY_CONFIG: GUID = GUID::from_u128(0xf8679f50_850a_41cf_9c72_430f290290c8);
        const IID_IPOLICY_CONFIG_VISTA: GUID = GUID::from_u128(0x568b9108_44bf_40b4_9006_86afe5b5a620);

        type SetDefaultEndpointFn =
            unsafe extern "system" fn(*mut c_void, PCWSTR, ERole) -> HRESULT;
        type ReleaseFn = unsafe extern "system" fn(*mut c_void) -> u32;

        let _com = ComGuard::init_mta();
        let wide_id = to_wide_null(device_id);

        unsafe {
            let unk: windows::core::IUnknown =
                CoCreateInstance(&CLSID_POLICY_CONFIG_CLIENT, None, CLSCTX_ALL)
                    .map_err(|e| format!("No se pudo abrir PolicyConfig de Windows: {e}"))?;

            let mut iface_ptr: *mut c_void = std::ptr::null_mut();
            let (slot_idx, hr) = {
                let h1 = windows::core::Interface::query(&unk, &IID_IPOLICY_CONFIG, &mut iface_ptr);
                if h1.is_ok() && !iface_ptr.is_null() {
                    (13usize, h1)
                } else {
                    iface_ptr = std::ptr::null_mut();
                    let h2 = windows::core::Interface::query(
                        &unk,
                        &IID_IPOLICY_CONFIG_VISTA,
                        &mut iface_ptr,
                    );
                    (12usize, h2)
                }
            };

            if hr.is_err() || iface_ptr.is_null() {
                return Err("Tu versión de Windows no expuso IPolicyConfig para cambiar la salida.".to_string());
            }

            let vtable = *(iface_ptr as *const *const usize);
            let set_default_fn: SetDefaultEndpointFn =
                std::mem::transmute(*vtable.add(slot_idx));
            let release_fn: ReleaseFn = std::mem::transmute(*vtable.add(2));

            let mut any_ok = false;
            for role in [eConsole, eMultimedia, eCommunications] {
                if set_default_fn(iface_ptr, PCWSTR(wide_id.as_ptr()), role).is_ok() {
                    any_ok = true;
                }
            }
            let _ = release_fn(iface_ptr);

            if !any_ok {
                return Err("No se pudo establecer el dispositivo de audio predeterminado.".to_string());
            }
        }

        Ok(list_audio_output_devices())
    }

    pub fn open_windows_settings_uri(uri: &str) -> Result<(), String> {
        let allowed = matches!(
            uri,
            "ms-settings:network-wifi"
                | "ms-settings:bluetooth"
                | "ms-settings:sound"
                | "ms-settings:display"
        );
        if !allowed {
            return Err("URI de configuración de Windows no permitido.".to_string());
        }
        let wide = to_wide_null(uri);
        unsafe {
            let res = ShellExecuteW(
                None,
                windows::core::w!("open"),
                PCWSTR(wide.as_ptr()),
                None,
                None,
                SW_SHOWNORMAL,
            );
            if res.0 as isize <= 32 {
                return Err(format!("No se pudo abrir {uri}."));
            }
        }
        Ok(())
    }
}

#[cfg(windows)]
pub fn get_wifi_state() -> WifiState {
    win_conn::get_wifi_state()
}

#[cfg(not(windows))]
pub fn get_wifi_state() -> WifiState {
    WifiState {
        available: true,
        enabled: true,
        connected: true,
        ssid: Some("Kerno_Fiber_5G".to_string()),
        signal_percent: 92,
        interface_name: Some("Wi-Fi".to_string()),
    }
}

#[cfg(windows)]
pub fn set_wifi_enabled(enabled: bool) -> Result<WifiState, String> {
    win_conn::set_wifi_enabled(enabled)
}

#[cfg(not(windows))]
pub fn set_wifi_enabled(enabled: bool) -> Result<WifiState, String> {
    Ok(WifiState {
        available: true,
        enabled,
        connected: enabled,
        ssid: if enabled {
            Some("Kerno_Fiber_5G".to_string())
        } else {
            None
        },
        signal_percent: if enabled { 92 } else { 0 },
        interface_name: Some("Wi-Fi".to_string()),
    })
}

#[cfg(windows)]
pub fn scan_wifi_networks() -> Result<Vec<WifiNetwork>, String> {
    win_conn::scan_wifi_networks()
}

#[cfg(not(windows))]
pub fn scan_wifi_networks() -> Result<Vec<WifiNetwork>, String> {
    Ok(Vec::new())
}

#[cfg(windows)]
pub fn connect_wifi_network(ssid: &str, password: Option<&str>) -> Result<WifiState, String> {
    win_conn::connect_wifi_network(ssid, password)
}

#[cfg(not(windows))]
pub fn connect_wifi_network(ssid: &str, _password: Option<&str>) -> Result<WifiState, String> {
    Ok(WifiState {
        available: true,
        enabled: true,
        connected: true,
        ssid: Some(ssid.to_string()),
        signal_percent: 88,
        interface_name: Some("Wi-Fi".to_string()),
    })
}

#[cfg(windows)]
pub fn disconnect_wifi() -> Result<WifiState, String> {
    win_conn::disconnect_wifi()
}

#[cfg(not(windows))]
pub fn disconnect_wifi() -> Result<WifiState, String> {
    Ok(WifiState {
        available: true,
        enabled: true,
        connected: false,
        ssid: None,
        signal_percent: 0,
        interface_name: Some("Wi-Fi".to_string()),
    })
}

#[cfg(windows)]
pub fn get_bluetooth_state() -> BluetoothState {
    win_conn::get_bluetooth_state()
}

#[cfg(not(windows))]
pub fn get_bluetooth_state() -> BluetoothState {
    BluetoothState {
        available: true,
        enabled: true,
        devices: Vec::new(),
    }
}

#[cfg(windows)]
pub fn set_bluetooth_enabled(enabled: bool) -> Result<BluetoothState, String> {
    win_conn::set_bluetooth_enabled(enabled)
}

#[cfg(not(windows))]
pub fn set_bluetooth_enabled(enabled: bool) -> Result<BluetoothState, String> {
    Ok(BluetoothState {
        available: true,
        enabled,
        devices: Vec::new(),
    })
}

#[cfg(windows)]
pub fn toggle_bluetooth_device(address: &str, connect: bool) -> Result<BluetoothState, String> {
    win_conn::toggle_bluetooth_device(address, connect)
}

#[cfg(not(windows))]
pub fn toggle_bluetooth_device(_address: &str, _connect: bool) -> Result<BluetoothState, String> {
    Ok(get_bluetooth_state())
}

#[cfg(windows)]
pub fn is_bluetooth_enabled_fast() -> bool {
    win_conn::get_radio_state(windows::Devices::Radios::RadioKind::Bluetooth).1
}

#[cfg(not(windows))]
pub fn is_bluetooth_enabled_fast() -> bool {
    true
}

#[cfg(windows)]
pub fn list_audio_output_devices() -> Vec<AudioOutputDevice> {
    win_conn::list_audio_output_devices()
}

#[cfg(not(windows))]
pub fn list_audio_output_devices() -> Vec<AudioOutputDevice> {
    Vec::new()
}

#[cfg(windows)]
pub fn set_default_audio_output(device_id: &str) -> Result<Vec<AudioOutputDevice>, String> {
    win_conn::set_default_audio_output(device_id)
}

#[cfg(not(windows))]
pub fn set_default_audio_output(_device_id: &str) -> Result<Vec<AudioOutputDevice>, String> {
    Ok(Vec::new())
}

#[cfg(windows)]
pub fn open_windows_settings_uri(uri: &str) -> Result<(), String> {
    win_conn::open_windows_settings_uri(uri)
}

#[cfg(not(windows))]
pub fn open_windows_settings_uri(_uri: &str) -> Result<(), String> {
    Ok(())
}

pub fn get_connectivity_state() -> ConnectivityState {
    ConnectivityState {
        wifi: get_wifi_state(),
        bluetooth: get_bluetooth_state(),
        audio_outputs: list_audio_output_devices(),
    }
}
