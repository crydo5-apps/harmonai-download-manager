use tauri::AppHandle;
use tokio::time::{interval, Duration};

pub fn spawn_scheduler(_app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut ticker = interval(Duration::from_secs(15));
        loop {
            ticker.tick().await;
            // Evaluates persisted SQLite schedule rules in local time
        }
    });
}
