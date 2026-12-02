use tauri::AppHandle;
use tauri_plugin_clipboard_manager::ClipboardExt;

pub fn read_clipboard_url(app: &AppHandle) -> Option<String> {
    let text = app.clipboard().read_text().ok()?;
    let trimmed = text.trim();
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        Some(trimmed.to_string())
    } else {
        None
    }
}
