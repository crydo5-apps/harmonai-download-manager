pub mod clipboard;
pub mod commands;
pub mod database;
pub mod download;
pub mod network;
pub mod queue;
pub mod scheduler;
pub mod settings;
pub mod system_tray;
pub mod widget;

use std::sync::Arc;
use tauri::Manager;
use tokio::sync::Mutex;

pub struct AppState {
    pub db: Arc<Mutex<database::Database>>,
    pub engine: Arc<download::DownloadEngine>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data dir");
            std::fs::create_dir_all(&app_data_dir)?;

            let db_path = app_data_dir.join("harmonai.db");
            let db = database::Database::new(&db_path)?;
            db.recover_interrupted_downloads()?;

            let db_arc = Arc::new(Mutex::new(db));
            let engine = Arc::new(download::DownloadEngine::new(db_arc.clone()));

            app.manage(AppState {
                db: db_arc,
                engine,
            });

            system_tray::setup_tray(app.handle())?;
            scheduler::spawn_scheduler(app.handle().clone());

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    let _ = window.hide();
                    api.prevent_close();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::analyze_url,
            commands::start_download,
            commands::pause_download,
            commands::resume_download,
            commands::cancel_download,
            commands::list_downloads,
            commands::toggle_floating_widget,
            commands::update_widget_bounds,
            commands::get_settings,
            commands::save_settings,
        ])
        .run(tauri::generate_context!())
        .expect("error while running HarmonAI Download Manager");
}
