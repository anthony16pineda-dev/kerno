use crate::models::{KernoConfig, SnapshotEntry};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

/// Global emergency atomic flags used by panic/exit hooks to guarantee Windows taskbar/explorer recovery
pub static EXPLORER_SUSPENDED_GLOBAL: AtomicBool = AtomicBool::new(false);
pub static EXPLORER_HIDDEN_GLOBAL: AtomicBool = AtomicBool::new(false);

pub struct AppState {
    pub config: Mutex<KernoConfig>,
    pub launcher_mode_active: AtomicBool,
    pub ui_unloaded: AtomicBool,
    pub running_app: Mutex<Option<(String, u32)>>,
    pub active_power_override: Mutex<Option<String>>,
    pub active_power_profile_id: Mutex<String>,
    pub last_ac_state: Mutex<Option<bool>>,
    pub icon_cache: Arc<Mutex<HashMap<String, String>>>,
    pub data_dir: PathBuf,
}

impl AppState {
    pub fn new() -> Self {
        let data_dir = Self::resolve_data_dir();
        let _ = fs::create_dir_all(data_dir.join("snapshots"));
        let _ = fs::create_dir_all(data_dir.join("icon-cache"));
        let config = Self::load_config(&data_dir);
        let initial_profile = config.ac_profile.id.clone();

        Self {
            config: Mutex::new(config),
            launcher_mode_active: AtomicBool::new(false),
            ui_unloaded: AtomicBool::new(false),
            running_app: Mutex::new(None),
            active_power_override: Mutex::new(None),
            active_power_profile_id: Mutex::new(initial_profile),
            last_ac_state: Mutex::new(None),
            icon_cache: Arc::new(Mutex::new(HashMap::new())),
            data_dir,
        }
    }

    fn resolve_data_dir() -> PathBuf {
        dirs::config_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("Kerno")
    }

    fn config_path(data_dir: &PathBuf) -> PathBuf {
        data_dir.join("config.json")
    }

    fn load_config(data_dir: &PathBuf) -> KernoConfig {
        let path = Self::config_path(data_dir);
        if let Ok(raw) = fs::read_to_string(&path) {
            if let Ok(cfg) = serde_json::from_str::<KernoConfig>(&raw) {
                return cfg;
            }
        }
        let default = KernoConfig::default();
        let _ = fs::create_dir_all(data_dir);
        if let Ok(json) = serde_json::to_string_pretty(&default) {
            let _ = fs::write(path, json);
        }
        default
    }

    pub fn save_config(&self) -> Result<(), String> {
        let cfg = self
            .config
            .lock()
            .map_err(|_| "Error interno accediendo a la configuración".to_string())?;
        let json = serde_json::to_string_pretty(&*cfg).map_err(|e| e.to_string())?;
        fs::create_dir_all(&self.data_dir).map_err(|e| e.to_string())?;
        fs::write(Self::config_path(&self.data_dir), json).map_err(|e| e.to_string())
    }

    pub fn snapshots_dir(&self) -> PathBuf {
        self.data_dir.join("snapshots")
    }

    pub fn save_snapshot(&self, entry: &SnapshotEntry) -> Result<(), String> {
        let dir = self.snapshots_dir();
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let path = dir.join(format!("{}.json", entry.id));
        let json = serde_json::to_string_pretty(entry).map_err(|e| e.to_string())?;
        fs::write(path, json).map_err(|e| e.to_string())
    }

    pub fn list_snapshots(&self) -> Vec<SnapshotEntry> {
        let dir = self.snapshots_dir();
        let mut items = Vec::new();
        if let Ok(entries) = fs::read_dir(dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.extension().and_then(|e| e.to_str()) == Some("json") {
                    if let Ok(raw) = fs::read_to_string(&p) {
                        if let Ok(snap) = serde_json::from_str::<SnapshotEntry>(&raw) {
                            items.push(snap);
                        }
                    }
                }
            }
        }
        items.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        items
    }

    pub fn set_explorer_suspended(&self, suspended: bool) {
        EXPLORER_SUSPENDED_GLOBAL.store(suspended, Ordering::SeqCst);
    }

    pub fn is_explorer_suspended(&self) -> bool {
        EXPLORER_SUSPENDED_GLOBAL.load(Ordering::SeqCst)
    }
}
