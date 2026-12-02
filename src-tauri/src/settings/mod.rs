use crate::database::Database;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub max_simultaneous_downloads: u32,
    pub connections_per_download: u32,
    pub max_speed_kbps: u64,
    pub clipboard_monitoring: bool,
    pub minimize_to_tray: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            max_simultaneous_downloads: 3,
            connections_per_download: 4,
            max_speed_kbps: 0,
            clipboard_monitoring: false,
            minimize_to_tray: true,
        }
    }
}

pub fn load_settings(db: &Database) -> AppSettings {
    db.get_setting("app_settings")
        .ok()
        .flatten()
        .and_then(|json| serde_json::from_str(&json).ok())
        .unwrap_or_default()
}

pub fn persist_settings(db: &Database, settings: &AppSettings) -> Result<(), String> {
    let json = serde_json::to_string(settings).map_err(|e| e.to_string())?;
    db.save_setting("app_settings", &json)
        .map_err(|e| e.to_string())
}
