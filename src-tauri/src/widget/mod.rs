use tauri::{AppHandle, Manager, PhysicalPosition};

pub fn set_widget_visibility(app: &AppHandle, visible: bool) -> Result<(), String> {
    let win = app
        .get_webview_window("floating-monitor")
        .ok_or_else(|| "floating-monitor window not registered".to_string())?;
    if visible {
        win.show().map_err(|e| e.to_string())?;
    } else {
        win.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn update_widget_window(
    app: &AppHandle,
    x: i32,
    y: i32,
    always_on_top: bool,
) -> Result<(), String> {
    let win = app
        .get_webview_window("floating-monitor")
        .ok_or_else(|| "floating-monitor window not registered".to_string())?;
    win.set_position(PhysicalPosition::new(x, y))
        .map_err(|e| e.to_string())?;
    win.set_always_on_top(always_on_top)
        .map_err(|e| e.to_string())?;
    Ok(())
}
