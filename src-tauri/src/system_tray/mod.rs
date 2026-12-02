use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager};

pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let show_item = MenuItem::with_id(app, "show", "Open HarmonAI Dashboard", true, None::<&str>)?;
    let widget_item =
        MenuItem::with_id(app, "widget", "Toggle Floating Monitor", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit HarmonAI", true, None::<&str>)?;

    let menu = Menu::with_items(app, &[&show_item, &widget_item, &quit_item])?;

    TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("HarmonAI Download Manager")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.set_focus();
                }
            }
            "widget" => {
                if let Some(win) = app.get_webview_window("floating-monitor") {
                    let visible = win.is_visible().unwrap_or(false);
                    if visible {
                        let _ = win.hide();
                    } else {
                        let _ = win.show();
                    }
                }
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .build(app)?;

    Ok(())
}
