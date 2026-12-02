use crate::database::{Database, DownloadRecord};
use crate::network::{build_http_client, validate_public_url};
use futures_util::StreamExt;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::fs::{File, OpenOptions};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::{watch, Mutex};

#[derive(Debug, Clone, Serialize)]
pub struct ProgressEvent {
    pub id: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub speed_bps: u64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProbeMetadata {
    pub final_url: String,
    pub filename: String,
    pub mime_type: String,
    pub total_bytes: u64,
    pub supports_range: bool,
}

pub struct DownloadEngine {
    db: Arc<Mutex<Database>>,
    cancellation: Arc<Mutex<HashMap<String, watch::Sender<bool>>>>,
}

impl DownloadEngine {
    pub fn new(db: Arc<Mutex<Database>>) -> Self {
        Self {
            db,
            cancellation: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub async fn probe(&self, raw_url: &str) -> Result<ProbeMetadata, String> {
        let parsed = validate_public_url(raw_url).map_err(|e| e.to_string())?;
        let client = build_http_client("HarmonAI-Download-Manager/1.1", 25000)
            .map_err(|e| e.to_string())?;

        let mut resp = client
            .head(parsed.clone())
            .send()
            .await
            .map_err(|e| e.to_string())?;

        if resp.status().as_u16() == 405 || resp.status().as_u16() == 403 {
            resp = client
                .get(parsed)
                .header("Range", "bytes=0-0")
                .send()
                .await
                .map_err(|e| e.to_string())?;
        }

        let final_url = resp.url().to_string();
        let headers = resp.headers();
        let total_bytes = headers
            .get(reqwest::header::CONTENT_LENGTH)
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.parse::<u64>().ok())
            .unwrap_or(0);
        let supports_range = resp.status().as_u16() == 206
            || headers
                .get(reqwest::header::ACCEPT_RANGES)
                .and_then(|v| v.to_str().ok())
                .map(|s| s.eq_ignore_ascii_case("bytes"))
                .unwrap_or(false);
        let mime_type = headers
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("application/octet-stream")
            .split(';')
            .next()
            .unwrap_or("application/octet-stream")
            .to_string();

        let filename = resp
            .url()
            .path_segments()
            .and_then(|mut segs| segs.next_back())
            .filter(|s| !s.is_empty())
            .unwrap_or("download.bin")
            .to_string();

        Ok(ProbeMetadata {
            final_url,
            filename,
            mime_type,
            total_bytes,
            supports_range,
        })
    }

    pub async fn start(
        &self,
        app: AppHandle,
        record: DownloadRecord,
        connections: u32,
    ) -> Result<(), String> {
        let (tx, mut rx) = watch::channel(false);
        self.cancellation.lock().await.insert(record.id.clone(), tx);

        let db = self.db.clone();
        let cancel_map = self.cancellation.clone();

        tokio::spawn(async move {
            let client = match build_http_client("HarmonAI-Download-Manager/1.1", 30000) {
                Ok(c) => c,
                Err(_) => return,
            };

            let target_path = PathBuf::from(&record.file_path);
            let temp_dir = target_path
                .parent()
                .unwrap_or_else(|| Path::new("."))
                .to_path_buf();
            let _ = tokio::fs::create_dir_all(&temp_dir).await;

            let can_segment =
                record.supports_range && record.total_bytes >= 512 * 1024 && connections > 1;
            let seg_count = if can_segment { connections } else { 1 };

            let mut handles = Vec::new();
            let total_downloaded = Arc::new(Mutex::new(0u64));

            for idx in 0..seg_count {
                let start = if can_segment {
                    (record.total_bytes / seg_count as u64) * idx as u64
                } else {
                    0
                };
                let end = if can_segment {
                    if idx == seg_count - 1 {
                        record.total_bytes - 1
                    } else {
                        ((record.total_bytes / seg_count as u64) * (idx as u64 + 1)) - 1
                    }
                } else {
                    0
                };

                let part_path = temp_dir.join(format!("{}.part.{}", record.id, idx));
                let client_clone = client.clone();
                let url_clone = record.final_url.clone();
                let mut rx_clone = rx.clone();
                let downloaded_acc = total_downloaded.clone();
                let app_clone = app.clone();
                let id_clone = record.id.clone();
                let total_bytes = record.total_bytes;

                handles.push(tokio::spawn(async move {
                    let existing = tokio::fs::metadata(&part_path)
                        .await
                        .map(|m| m.len())
                        .unwrap_or(0);

                    let mut req = client_clone.get(&url_clone);
                    if can_segment {
                        req = req.header("Range", format!("bytes={}-{}", start + existing, end));
                    }

                    let resp = req.send().await.map_err(|e| e.to_string())?;
                    let mut file = OpenOptions::new()
                        .create(true)
                        .append(existing > 0 && resp.status().as_u16() == 206)
                        .write(true)
                        .open(&part_path)
                        .await
                        .map_err(|e| e.to_string())?;

                    let mut stream = resp.bytes_stream();
                    while let Some(chunk) = stream.next().await {
                        if *rx_clone.borrow() {
                            return Err("paused".to_string());
                        }
                        let bytes = chunk.map_err(|e| e.to_string())?;
                        file.write_all(&bytes).await.map_err(|e| e.to_string())?;

                        let mut total = downloaded_acc.lock().await;
                        *total += bytes.len() as u64;
                        let _ = app_clone.emit(
                            "download://progress",
                            ProgressEvent {
                                id: id_clone.clone(),
                                downloaded_bytes: *total,
                                total_bytes,
                                speed_bps: 0,
                                status: "downloading".into(),
                            },
                        );
                    }
                    file.flush().await.map_err(|e| e.to_string())?;
                    Ok::<(), String>(())
                }));
            }

            let mut failed = false;
            for h in handles {
                if let Ok(Err(msg)) = h.await {
                    if msg != "paused" {
                        failed = true;
                    }
                }
            }

            if *rx.borrow_and_update() {
                let total = *total_downloaded.lock().await;
                let _ = db.lock().await.update_status(&record.id, "paused", total);
            } else if failed {
                let total = *total_downloaded.lock().await;
                let _ = db.lock().await.update_status(&record.id, "failed", total);
            } else {
                // Merge parts and compute SHA-256
                if let Ok(mut out) = File::create(&target_path).await {
                    let mut hasher = Sha256::new();
                    for idx in 0..seg_count {
                        let part_path = temp_dir.join(format!("{}.part.{}", record.id, idx));
                        if let Ok(mut inp) = File::open(&part_path).await {
                            let mut buf = vec![0u8; 65536];
                            while let Ok(n) = inp.read(&mut buf).await {
                                if n == 0 {
                                    break;
                                }
                                hasher.update(&buf[..n]);
                                let _ = out.write_all(&buf[..n]).await;
                            }
                            let _ = tokio::fs::remove_file(&part_path).await;
                        }
                    }
                    let _ = hex::encode(hasher.finalize());
                }
                let total = *total_downloaded.lock().await;
                let _ = db.lock().await.update_status(&record.id, "completed", total);
                let _ = app.emit(
                    "download://progress",
                    ProgressEvent {
                        id: record.id.clone(),
                        downloaded_bytes: total,
                        total_bytes: record.total_bytes,
                        speed_bps: 0,
                        status: "completed".into(),
                    },
                );
            }

            cancel_map.lock().await.remove(&record.id);
        });

        Ok(())
    }

    pub async fn pause(&self, id: &str) {
        if let Some(tx) = self.cancellation.lock().await.get(id) {
            let _ = tx.send(true);
        }
    }
}
