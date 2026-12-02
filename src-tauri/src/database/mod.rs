use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadRecord {
    pub id: String,
    pub url: String,
    pub final_url: String,
    pub filename: String,
    pub mime_type: String,
    pub category: String,
    pub total_bytes: u64,
    pub downloaded_bytes: u64,
    pub status: String,
    pub priority: String,
    pub supports_range: bool,
    pub connections: u32,
    pub destination_dir: String,
    pub file_path: String,
}

pub struct Database {
    conn: Connection,
}

impl Database {
    pub fn new(path: &Path) -> rusqlite::Result<Self> {
        let conn = Connection::open(path)?;
        conn.execute_batch(include_str!("../../migrations/001_init.sql"))?;
        Ok(Self { conn })
    }

    pub fn recover_interrupted_downloads(&self) -> rusqlite::Result<usize> {
        self.conn.execute(
            "UPDATE downloads SET status = 'paused', speed_bps = 0 WHERE status IN ('downloading', 'analyzing')",
            [],
        )
    }

    pub fn insert_download(&self, rec: &DownloadRecord) -> rusqlite::Result<()> {
        let now = chrono::Utc::now().to_rfc3339();
        self.conn.execute(
            "INSERT INTO downloads (id, url, final_url, filename, mime_type, category, total_bytes, downloaded_bytes, status, priority, supports_range, connections, destination_dir, file_path, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?15)",
            params![
                rec.id,
                rec.url,
                rec.final_url,
                rec.filename,
                rec.mime_type,
                rec.category,
                rec.total_bytes as i64,
                rec.downloaded_bytes as i64,
                rec.status,
                rec.priority,
                if rec.supports_range { 1 } else { 0 },
                rec.connections,
                rec.destination_dir,
                rec.file_path,
                now
            ],
        )?;
        Ok(())
    }

    pub fn update_status(&self, id: &str, status: &str, downloaded: u64) -> rusqlite::Result<()> {
        let now = chrono::Utc::now().to_rfc3339();
        self.conn.execute(
            "UPDATE downloads SET status = ?1, downloaded_bytes = ?2, updated_at = ?3 WHERE id = ?4",
            params![status, downloaded as i64, now, id],
        )?;
        Ok(())
    }

    pub fn list_downloads(&self) -> rusqlite::Result<Vec<DownloadRecord>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, url, final_url, filename, mime_type, category, total_bytes, downloaded_bytes, status, priority, supports_range, connections, destination_dir, file_path FROM downloads ORDER BY queue_order ASC, created_at DESC"
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(DownloadRecord {
                id: row.get(0)?,
                url: row.get(1)?,
                final_url: row.get(2)?,
                filename: row.get(3)?,
                mime_type: row.get(4)?,
                category: row.get(5)?,
                total_bytes: row.get::<_, i64>(6)? as u64,
                downloaded_bytes: row.get::<_, i64>(7)? as u64,
                status: row.get(8)?,
                priority: row.get(9)?,
                supports_range: row.get::<_, i64>(10)? == 1,
                connections: row.get::<_, u32>(11)?,
                destination_dir: row.get(12)?,
                file_path: row.get(13)?,
            })
        })?;

        let mut list = Vec::new();
        for r in rows {
            list.push(r?);
        }
        Ok(list)
    }

    pub fn get_setting(&self, key: &str) -> rusqlite::Result<Option<String>> {
        let mut stmt = self
            .conn
            .prepare("SELECT value_json FROM settings WHERE key = ?1")?;
        let mut rows = stmt.query(params![key])?;
        if let Some(row) = rows.next()? {
            Ok(Some(row.get(0)?))
        } else {
            Ok(None)
        }
    }

    pub fn save_setting(&self, key: &str, value_json: &str) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT INTO settings (key, value_json) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
            params![key, value_json],
        )?;
        Ok(())
    }
}
