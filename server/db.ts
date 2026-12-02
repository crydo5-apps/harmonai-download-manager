import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AppSettings,
  CategoryRule,
  DownloadItem,
  DownloadPriority,
  DownloadSegment,
  DownloadStatus,
  NotificationItem,
  ScheduleRule,
} from '../src/types/download.ts';

export const DATA_ROOT = path.resolve(process.cwd(), 'data');
export const DOWNLOADS_ROOT = path.resolve(DATA_ROOT, 'downloads');
export const TEMP_ROOT = path.resolve(DATA_ROOT, 'temp');
export const DEFAULT_DB_PATH = path.resolve(DATA_ROOT, 'harmonai.db');

const DEFAULT_CATEGORIES: CategoryRule[] = [
  {
    id: 'cat-images',
    name: 'Images',
    folderName: 'Images',
    extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'bmp', 'ico', 'avif', 'tiff'],
    isDefault: true,
  },
  {
    id: 'cat-videos',
    name: 'Videos',
    folderName: 'Videos',
    extensions: ['mp4', 'mkv', 'webm', 'mov', 'avi', 'flv', 'm4v', 'wmv'],
    isDefault: true,
  },
  {
    id: 'cat-audio',
    name: 'Audio',
    folderName: 'Audio',
    extensions: ['mp3', 'flac', 'wav', 'aac', 'ogg', 'm4a', 'opus', 'wma'],
    isDefault: true,
  },
  {
    id: 'cat-documents',
    name: 'Documents',
    folderName: 'Documents',
    extensions: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'csv', 'json', 'xml', 'epub'],
    isDefault: true,
  },
  {
    id: 'cat-archives',
    name: 'Archives',
    folderName: 'Archives',
    extensions: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'zst', 'iso'],
    isDefault: true,
  },
  {
    id: 'cat-software',
    name: 'Software',
    folderName: 'Software',
    extensions: ['exe', 'msi', 'msix', 'dmg', 'pkg', 'deb', 'rpm', 'appimage', 'apk', 'dll', 'whl'],
    isDefault: true,
  },
  {
    id: 'cat-other',
    name: 'Other',
    folderName: 'Other',
    extensions: [],
    isDefault: true,
  },
];

export function createDefaultSettings(downloadsRoot = DOWNLOADS_ROOT): AppSettings {
  return {
    general: {
      defaultDownloadDir: downloadsRoot,
      startWithWindows: false,
      minimizeToTray: true,
      language: 'en-US',
      theme: 'harmonai-dark',
      notificationsEnabled: true,
    },
    download: {
      maxSimultaneousDownloads: 3,
      connectionsPerDownload: 4,
      maxSpeedKbps: 0,
      retryCount: 3,
      retryDelaySec: 5,
      autoResume: true,
      defaultCategory: 'Auto',
      autoOrganizeByCategory: true,
    },
    widget: {
      alwaysOnTop: true,
      defaultMode: 'compact',
      opacity: 0.94,
      x: 24,
      y: 24,
      visible: false,
      startupVisibility: false,
    },
    network: {
      proxyUrl: '',
      connectionTimeoutMs: 25000,
      userAgent: 'HarmonAI-Download-Manager/1.1 (Windows NT 10.0; Win64; x64)',
    },
    privacy: {
      clipboardMonitoring: false,
      retainHistoryDays: 90,
    },
  };
}

export class HarmonDatabase {
  public db: DatabaseSync;
  public downloadsRoot: string;
  public tempRoot: string;

  constructor(
    dbPath = DEFAULT_DB_PATH,
    downloadsRoot = DOWNLOADS_ROOT,
    tempRoot = TEMP_ROOT
  ) {
    this.downloadsRoot = path.resolve(downloadsRoot);
    this.tempRoot = path.resolve(tempRoot);

    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    fs.mkdirSync(this.downloadsRoot, { recursive: true });
    fs.mkdirSync(this.tempRoot, { recursive: true });

    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.migrate();
    this.seedDefaults();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS migrations (
        id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);

    const applied = this.db
      .prepare('SELECT id FROM migrations WHERE id = ?')
      .get('001_initial_schema');

    if (!applied) {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS downloads (
          id TEXT PRIMARY KEY,
          url TEXT NOT NULL,
          final_url TEXT NOT NULL,
          filename TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          category TEXT NOT NULL,
          total_bytes INTEGER NOT NULL DEFAULT 0,
          downloaded_bytes INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL,
          priority TEXT NOT NULL DEFAULT 'normal',
          queue_order INTEGER NOT NULL DEFAULT 0,
          supports_range INTEGER NOT NULL DEFAULT 0,
          connections INTEGER NOT NULL DEFAULT 1,
          segments_json TEXT NOT NULL DEFAULT '[]',
          speed_bps INTEGER NOT NULL DEFAULT 0,
          avg_speed_bps INTEGER NOT NULL DEFAULT 0,
          eta_seconds INTEGER,
          error_message TEXT,
          retry_count INTEGER NOT NULL DEFAULT 0,
          max_retries INTEGER NOT NULL DEFAULT 3,
          sha256_actual TEXT,
          etag TEXT,
          last_modified TEXT,
          destination_dir TEXT NOT NULL,
          file_path TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          completed_at TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_downloads_status ON downloads(status);
        CREATE INDEX IF NOT EXISTS idx_downloads_queue ON downloads(queue_order);

        CREATE TABLE IF NOT EXISTS categories (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL UNIQUE,
          folder_name TEXT NOT NULL,
          extensions_json TEXT NOT NULL,
          is_default INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS schedules (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          start_time TEXT NOT NULL,
          end_time TEXT NOT NULL,
          days_json TEXT NOT NULL,
          action TEXT NOT NULL,
          daily INTEGER NOT NULL DEFAULT 1,
          last_triggered_date TEXT
        );

        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS notifications (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          url TEXT,
          read INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );
      `);

      this.db
        .prepare('INSERT INTO migrations (id, applied_at) VALUES (?, ?)')
        .run('001_initial_schema', new Date().toISOString());
    }
  }

  private seedDefaults(): void {
    const insertCat = this.db.prepare(
      'INSERT OR IGNORE INTO categories (id, name, folder_name, extensions_json, is_default) VALUES (?, ?, ?, ?, ?)'
    );
    for (const cat of DEFAULT_CATEGORIES) {
      insertCat.run(
        cat.id,
        cat.name,
        cat.folderName,
        JSON.stringify(cat.extensions),
        cat.isDefault ? 1 : 0
      );
      fs.mkdirSync(path.join(this.downloadsRoot, cat.folderName), { recursive: true });
    }

    const defaults = createDefaultSettings(this.downloadsRoot);
    const insertSetting = this.db.prepare(
      'INSERT OR IGNORE INTO settings (key, value_json) VALUES (?, ?)'
    );
    for (const [key, val] of Object.entries(defaults)) {
      insertSetting.run(key, JSON.stringify(val));
    }
  }

  public recoverInterruptedDownloads(): number {
    const interrupted = this.db
      .prepare("SELECT * FROM downloads WHERE status IN ('downloading', 'analyzing')")
      .all() as Array<Record<string, unknown>>;

    if (interrupted.length === 0) return 0;

    const settings = this.getSettings();
    const updateStmt = this.db.prepare(`
      UPDATE downloads
      SET status = ?, downloaded_bytes = ?, segments_json = ?, speed_bps = 0, eta_seconds = NULL, error_message = ?, updated_at = ?
      WHERE id = ?
    `);

    const now = new Date().toISOString();
    let recovered = 0;

    for (const row of interrupted) {
      const id = String(row.id);
      const supportsRange = Number(row.supports_range) === 1;
      const segments: DownloadSegment[] = JSON.parse(String(row.segments_json || '[]'));

      let actualBytes = 0;
      if (segments.length > 0 && supportsRange) {
        for (const seg of segments) {
          const partPath = path.join(this.tempRoot, `${id}.part.${seg.index}`);
          if (fs.existsSync(partPath)) {
            const stat = fs.statSync(partPath);
            const maxSegLen = seg.end - seg.start + 1;
            seg.downloaded = Math.min(stat.size, maxSegLen);
            seg.completed = seg.downloaded >= maxSegLen;
            actualBytes += seg.downloaded;
          } else {
            seg.downloaded = 0;
            seg.completed = false;
          }
        }
      } else {
        const singlePart = path.join(this.tempRoot, `${id}.part.0`);
        if (fs.existsSync(singlePart)) {
          actualBytes = fs.statSync(singlePart).size;
        }
      }

      const nextStatus: DownloadStatus = settings.download.autoResume
        ? 'queued'
        : 'paused';
      const msg = supportsRange
        ? 'Recovered partial download after restart.'
        : 'Interrupted prior session; ready to restart.';

      updateStmt.run(
        nextStatus,
        supportsRange ? actualBytes : 0,
        JSON.stringify(segments),
        msg,
        now,
        id
      );
      recovered++;
    }

    this.addNotification({
      id: `notif-recover-${Date.now()}`,
      type: 'info',
      title: 'Session Recovery Complete',
      message: `Recovered ${recovered} unfinished download${recovered === 1 ? '' : 's'} from SQLite state.`,
      read: false,
      createdAt: now,
    });

    return recovered;
  }

  private mapDownloadRow(row: Record<string, unknown>): DownloadItem {
    return {
      id: String(row.id),
      url: String(row.url),
      finalUrl: String(row.final_url),
      filename: String(row.filename),
      mimeType: String(row.mime_type),
      category: String(row.category),
      totalBytes: Number(row.total_bytes || 0),
      downloadedBytes: Number(row.downloaded_bytes || 0),
      status: String(row.status) as DownloadStatus,
      priority: String(row.priority) as DownloadPriority,
      queueOrder: Number(row.queue_order || 0),
      supportsRange: Number(row.supports_range) === 1,
      connections: Number(row.connections || 1),
      segments: JSON.parse(String(row.segments_json || '[]')),
      speedBps: Number(row.speed_bps || 0),
      avgSpeedBps: Number(row.avg_speed_bps || 0),
      etaSeconds: row.eta_seconds === null || row.eta_seconds === undefined ? null : Number(row.eta_seconds),
      errorMessage: row.error_message ? String(row.error_message) : null,
      retryCount: Number(row.retry_count || 0),
      maxRetries: Number(row.max_retries || 3),
      sha256Actual: row.sha256_actual ? String(row.sha256_actual) : null,
      etag: row.etag ? String(row.etag) : null,
      lastModified: row.last_modified ? String(row.last_modified) : null,
      destinationDir: String(row.destination_dir),
      filePath: String(row.file_path),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      completedAt: row.completed_at ? String(row.completed_at) : null,
    };
  }

  public listDownloads(): DownloadItem[] {
    const rows = this.db
      .prepare('SELECT * FROM downloads ORDER BY queue_order ASC, created_at DESC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapDownloadRow(r));
  }

  public getDownload(id: string): DownloadItem | null {
    const row = this.db
      .prepare('SELECT * FROM downloads WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapDownloadRow(row) : null;
  }

  public getNextQueueOrder(): number {
    const row = this.db
      .prepare('SELECT COALESCE(MAX(queue_order), 0) AS max_order FROM downloads')
      .get() as { max_order: number };
    return Number(row.max_order || 0) + 1;
  }

  public insertDownload(item: DownloadItem): void {
    this.db
      .prepare(`
        INSERT INTO downloads (
          id, url, final_url, filename, mime_type, category,
          total_bytes, downloaded_bytes, status, priority, queue_order,
          supports_range, connections, segments_json, speed_bps, avg_speed_bps,
          eta_seconds, error_message, retry_count, max_retries, sha256_actual,
          etag, last_modified, destination_dir, file_path, created_at, updated_at, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        item.id,
        item.url,
        item.finalUrl,
        item.filename,
        item.mimeType,
        item.category,
        item.totalBytes,
        item.downloadedBytes,
        item.status,
        item.priority,
        item.queueOrder,
        item.supportsRange ? 1 : 0,
        item.connections,
        JSON.stringify(item.segments),
        item.speedBps,
        item.avgSpeedBps,
        item.etaSeconds,
        item.errorMessage,
        item.retryCount,
        item.maxRetries,
        item.sha256Actual,
        item.etag,
        item.lastModified,
        item.destinationDir,
        item.filePath,
        item.createdAt,
        item.updatedAt,
        item.completedAt
      );
  }

  public updateDownload(item: DownloadItem): void {
    this.db
      .prepare(`
        UPDATE downloads SET
          final_url = ?, filename = ?, mime_type = ?, category = ?,
          total_bytes = ?, downloaded_bytes = ?, status = ?, priority = ?, queue_order = ?,
          supports_range = ?, connections = ?, segments_json = ?, speed_bps = ?, avg_speed_bps = ?,
          eta_seconds = ?, error_message = ?, retry_count = ?, max_retries = ?, sha256_actual = ?,
          etag = ?, last_modified = ?, destination_dir = ?, file_path = ?, updated_at = ?, completed_at = ?
        WHERE id = ?
      `)
      .run(
        item.finalUrl,
        item.filename,
        item.mimeType,
        item.category,
        item.totalBytes,
        item.downloadedBytes,
        item.status,
        item.priority,
        item.queueOrder,
        item.supportsRange ? 1 : 0,
        item.connections,
        JSON.stringify(item.segments),
        item.speedBps,
        item.avgSpeedBps,
        item.etaSeconds,
        item.errorMessage,
        item.retryCount,
        item.maxRetries,
        item.sha256Actual,
        item.etag,
        item.lastModified,
        item.destinationDir,
        item.filePath,
        item.updatedAt,
        item.completedAt,
        item.id
      );
  }

  public deleteDownload(id: string): void {
    this.db.prepare('DELETE FROM downloads WHERE id = ?').run(id);
  }

  public clearHistory(statuses: DownloadStatus[] = ['completed', 'failed', 'canceled']): number {
    const placeholders = statuses.map(() => '?').join(',');
    const res = this.db
      .prepare(`DELETE FROM downloads WHERE status IN (${placeholders})`)
      .run(...statuses);
    return Number(res.changes || 0);
  }

  public listCategories(): CategoryRule[] {
    const rows = this.db
      .prepare('SELECT * FROM categories ORDER BY is_default DESC, name ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      folderName: String(r.folder_name),
      extensions: JSON.parse(String(r.extensions_json || '[]')),
      isDefault: Number(r.is_default) === 1,
    }));
  }

  public upsertCategory(cat: CategoryRule): void {
    this.db
      .prepare(`
        INSERT INTO categories (id, name, folder_name, extensions_json, is_default)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          folder_name = excluded.folder_name,
          extensions_json = excluded.extensions_json
      `)
      .run(cat.id, cat.name, cat.folderName, JSON.stringify(cat.extensions), cat.isDefault ? 1 : 0);
    fs.mkdirSync(path.join(this.downloadsRoot, cat.folderName), { recursive: true });
  }

  public deleteCategory(id: string): boolean {
    const res = this.db
      .prepare('DELETE FROM categories WHERE id = ? AND is_default = 0')
      .run(id);
    return Number(res.changes || 0) > 0;
  }

  public listSchedules(): ScheduleRule[] {
    const rows = this.db
      .prepare('SELECT * FROM schedules ORDER BY start_time ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      enabled: Number(r.enabled) === 1,
      startTime: String(r.start_time),
      endTime: String(r.end_time),
      days: JSON.parse(String(r.days_json || '[]')),
      action: String(r.action) as 'start_queue' | 'pause_queue',
      daily: Number(r.daily) === 1,
      lastTriggeredDate: r.last_triggered_date ? String(r.last_triggered_date) : null,
    }));
  }

  public upsertSchedule(rule: ScheduleRule): void {
    this.db
      .prepare(`
        INSERT INTO schedules (id, name, enabled, start_time, end_time, days_json, action, daily, last_triggered_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          enabled = excluded.enabled,
          start_time = excluded.start_time,
          end_time = excluded.end_time,
          days_json = excluded.days_json,
          action = excluded.action,
          daily = excluded.daily,
          last_triggered_date = excluded.last_triggered_date
      `)
      .run(
        rule.id,
        rule.name,
        rule.enabled ? 1 : 0,
        rule.startTime,
        rule.endTime,
        JSON.stringify(rule.days),
        rule.action,
        rule.daily ? 1 : 0,
        rule.lastTriggeredDate
      );
  }

  public deleteSchedule(id: string): void {
    this.db.prepare('DELETE FROM schedules WHERE id = ?').run(id);
  }

  public getSettings(): AppSettings {
    const defaults = createDefaultSettings(this.downloadsRoot);
    const rows = this.db
      .prepare('SELECT key, value_json FROM settings')
      .all() as Array<{ key: string; value_json: string }>;

    const result: Record<string, unknown> = { ...defaults };
    for (const row of rows) {
      try {
        const parsed = JSON.parse(row.value_json);
        if (row.key in defaults) {
          result[row.key] = {
            ...(defaults[row.key as keyof AppSettings] as unknown as Record<string, unknown>),
            ...(parsed as Record<string, unknown>),
          };
        }
      } catch {
        // Ignore malformed setting row
      }
    }
    return result as unknown as AppSettings;
  }

  public updateSettings(partial: Partial<AppSettings>): AppSettings {
    const current = this.getSettings();
    const merged: AppSettings = {
      general: { ...current.general, ...(partial.general || {}) },
      download: { ...current.download, ...(partial.download || {}) },
      widget: { ...current.widget, ...(partial.widget || {}) },
      network: { ...current.network, ...(partial.network || {}) },
      privacy: { ...current.privacy, ...(partial.privacy || {}) },
    };

    // Confine download dir inside downloadsRoot for safe server sandbox execution
    merged.general.defaultDownloadDir = this.downloadsRoot;
    merged.download.maxSimultaneousDownloads = Math.max(1, Math.min(10, Number(merged.download.maxSimultaneousDownloads) || 3));
    merged.download.connectionsPerDownload = Math.max(1, Math.min(16, Number(merged.download.connectionsPerDownload) || 4));
    merged.download.maxSpeedKbps = Math.max(0, Number(merged.download.maxSpeedKbps) || 0);
    merged.download.retryCount = Math.max(0, Math.min(20, Number(merged.download.retryCount) || 3));
    merged.download.retryDelaySec = Math.max(1, Math.min(300, Number(merged.download.retryDelaySec) || 5));
    merged.widget.opacity = Math.max(0.4, Math.min(1, Number(merged.widget.opacity) || 0.94));
    merged.network.connectionTimeoutMs = Math.max(3000, Math.min(120000, Number(merged.network.connectionTimeoutMs) || 25000));

    const stmt = this.db.prepare(
      'INSERT INTO settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json'
    );
    for (const [k, v] of Object.entries(merged)) {
      stmt.run(k, JSON.stringify(v));
    }

    return merged;
  }

  public listNotifications(limit = 30): NotificationItem[] {
    const rows = this.db
      .prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      type: String(r.type) as NotificationItem['type'],
      title: String(r.title),
      message: String(r.message),
      url: r.url ? String(r.url) : undefined,
      read: Number(r.read) === 1,
      createdAt: String(r.created_at),
    }));
  }

  public addNotification(item: NotificationItem): void {
    this.db
      .prepare(
        'INSERT INTO notifications (id, type, title, message, url, read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        item.id,
        item.type,
        item.title,
        item.message,
        item.url ?? null,
        item.read ? 1 : 0,
        item.createdAt
      );
    // Keep last 100 notifications
    this.db.exec(`
      DELETE FROM notifications WHERE id NOT IN (
        SELECT id FROM notifications ORDER BY created_at DESC LIMIT 100
      );
    `);
  }

  public markAllNotificationsRead(): void {
    this.db.prepare('UPDATE notifications SET read = 1').run();
  }

  public close(): void {
    this.db.close();
  }
}
