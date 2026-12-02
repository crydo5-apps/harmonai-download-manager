use crate::database::DownloadRecord;
use crate::download::ProbeMetadata;
use crate::settings::AppSettings;
use crate::{widget, AppState};
use tauri::{AppHandle, Manager, State};

#[tauri::command]
pub async fn analyze_url(state: State<'_, AppState>, url: String) -> Result<ProbeMetadata, String> {
    state.engine.probe(&url).await
}

#[tauri::command]
pub async fn start_download(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
    category: Option<String>,
) -> Result<DownloadRecord, String> {
    let meta = state.engine.probe(&url).await?;
    let id = uuid::Uuid::new_v4().to_string();
    let download_dir = app
        .path()
        .download_dir()
        .unwrap_or_else(|_| std::path::PathBuf::from("."));
    let safe_name = meta
        .filename
        .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_");
    let cat = category.unwrap_or_else(|| "Other".into());
    let dest_dir = download_dir.join("HarmonAI").join(&cat);
    let file_path = dest_dir.join(&safe_name);

    let record = DownloadRecord {
        id,
        url,
        final_url: meta.final_url,
        filename: safe_name,
        mime_type: meta.mime_type,
        category: cat,
        total_bytes: meta.total_bytes,
        downloaded_bytes: 0,
        status: "downloading".into(),
        priority: "normal".into(),
        supports_range: meta.supports_range,
        connections: 4,
        destination_dir: dest_dir.to_string_lossy().to_string(),
        file_path: file_path.to_string_lossy().to_string(),
    };

    state
        .db
        .lock()
        .await
        .insert_download(&record)
        .map_err(|e| e.to_string())?;
    state.engine.start(app, record.clone(), 4).await?;
    Ok(record)
}

#[tauri::command]
pub async fn pause_download(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.engine.pause(&id).await;
    Ok(())
}

#[tauri::command]
pub async fn resume_download(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    let list = state
        .db
        .lock()
        .await
        .list_downloads()
        .map_err(|e| e.to_string())?;
    if let Some(rec) = list.into_iter().find(|r| r.id == id) {
        state.engine.start(app, rec, 4).await?;
    }
    Ok(())
}

#[tauri::command]
pub async fn cancel_download(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.engine.pause(&id).await;
    state
        .db
        .lock()
        .await
        .update_status(&id, "canceled", 0)
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn list_downloads(state: State<'_, AppState>) -> Result<Vec<DownloadRecord>, String> {
    state
        .db
        .lock()
        .await
        .list_downloads()
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn toggle_floating_widget(app: AppHandle, visible: bool) -> Result<(), String> {
    widget::set_widget_visibility(&app, visible)
}

#[tauri::command]
pub async fn update_widget_bounds(
    app: AppHandle,
    x: i32,
    y: i32,
    always_on_top: bool,
) -> Result<(), String> {
    widget::update_widget_window(&app, x, y, always_on_top)
}

#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    let db = state.db.lock().await;
    Ok(crate::settings::load_settings(&db))
}

#[tauri::command]
pub async fn save_settings(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<(), String> {
    let db = state.db.lock().await;
    crate::settings::persist_settings(&db, &settings)
}
