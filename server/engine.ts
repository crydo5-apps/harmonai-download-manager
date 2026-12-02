import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import type {
  AppSettings,
  CategoryRule,
  DashboardSnapshot,
  DiskStats,
  DownloadItem,
  DownloadPriority,
  DownloadSegment,
  ScheduleRule,
} from '../src/types/download.ts';
import { detectCategory, probeRemoteUrl } from './analyzer.ts';
import { HarmonDatabase } from './db.ts';
import {
  resolveSafePath,
  sanitizeFilename,
  sanitizeFolderName,
  validateRemoteUrl,
  type UrlValidationOptions,
} from './security.ts';

interface ActiveTask {
  id: string;
  item: DownloadItem;
  controller: AbortController;
  startedAt: number;
  bytesInWindow: number;
  windowStart: number;
  lastPersistAt: number;
}

class BandwidthLimiter {
  private lastRefill = Date.now();
  private tokens = 0;

  public async consume(bytes: number, maxKbps: number, signal: AbortSignal): Promise<void> {
    if (maxKbps <= 0) return;
    const rateBytesPerSec = maxKbps * 1024;
    const maxBurst = Math.max(rateBytesPerSec, 64 * 1024);

    while (!signal.aborted) {
      const now = Date.now();
      const elapsed = (now - this.lastRefill) / 1000;
      this.lastRefill = now;
      this.tokens = Math.min(maxBurst, this.tokens + elapsed * rateBytesPerSec);

      if (this.tokens >= bytes) {
        this.tokens -= bytes;
        return;
      }

      const deficit = bytes - this.tokens;
      const waitMs = Math.min(250, Math.max(15, Math.ceil((deficit / rateBytesPerSec) * 1000)));
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, waitMs);
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true }
        );
      });
    }
  }
}

export class DownloadEngine extends EventEmitter {
  public db: HarmonDatabase;
  private activeTasks = new Map<string, ActiveTask>();
  private queueRunning = true;
  private queuePaused = false;
  private speedHistory: number[] = Array(24).fill(0);
  private limiter = new BandwidthLimiter();
  private validationOptions: UrlValidationOptions;
  private tickTimer: NodeJS.Timeout | null = null;
  private schedulerTimer: NodeJS.Timeout | null = null;
  private retryTimers = new Map<string, NodeJS.Timeout>();

  constructor(db: HarmonDatabase, options: { validation?: UrlValidationOptions } = {}) {
    super();
    this.db = db;
    this.validationOptions = options.validation || {};
  }

  public startBackgroundLoops(): void {
    this.db.recoverInterruptedDownloads();

    this.tickTimer = setInterval(() => {
      this.updateLiveMetricsAndBroadcast();
    }, 350);

    this.schedulerTimer = setInterval(() => {
      this.evaluateSchedules();
    }, 15000);

    this.processQueue();
  }

  public stopBackgroundLoops(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    for (const timer of this.retryTimers.values()) {
      clearTimeout(timer);
    }
    this.retryTimers.clear();
    for (const task of this.activeTasks.values()) {
      task.controller.abort();
    }
    this.activeTasks.clear();
  }

  public getDiskStats(): DiskStats {
    try {
      const stat = fs.statfsSync(this.db.downloadsRoot);
      return {
        downloadRoot: this.db.downloadsRoot,
        freeBytes: Number(stat.bfree) * Number(stat.bsize),
        totalBytes: Number(stat.blocks) * Number(stat.bsize),
      };
    } catch {
      return {
        downloadRoot: this.db.downloadsRoot,
        freeBytes: 0,
        totalBytes: 0,
      };
    }
  }

  public getSnapshot(): DashboardSnapshot {
    const downloads = this.db.listDownloads();
    const categories = this.db.listCategories();
    const schedules = this.db.listSchedules();
    const settings = this.db.getSettings();
    const notifications = this.db.listNotifications();
    const disk = this.getDiskStats();

    const active = downloads.filter((d) => d.status === 'downloading' || d.status === 'analyzing');
    const queued = downloads.filter((d) => d.status === 'queued');
    const completed = downloads.filter((d) => d.status === 'completed');

    const currentGlobalSpeedBps = active.reduce((sum, d) => sum + (d.speedBps || 0), 0);
    const totalDownloadedBytes = completed.reduce((sum, d) => sum + d.downloadedBytes, 0) +
      active.reduce((sum, d) => sum + d.downloadedBytes, 0);

    const avgPool = completed.filter((d) => d.avgSpeedBps > 0);
    const averageSpeedBps =
      active.length > 0
        ? currentGlobalSpeedBps
        : avgPool.length > 0
          ? Math.round(avgPool.reduce((s, d) => s + d.avgSpeedBps, 0) / avgPool.length)
          : 0;

    return {
      downloads,
      categories,
      schedules,
      settings,
      notifications,
      queue: {
        running: this.queueRunning && !this.queuePaused,
        paused: this.queuePaused,
        activeCount: active.length,
        queuedCount: queued.length,
        globalSpeedBps: currentGlobalSpeedBps,
      },
      disk,
      stats: {
        activeDownloads: active.length,
        completedDownloads: completed.length,
        totalDownloadedBytes,
        currentGlobalSpeedBps,
        averageSpeedBps,
        speedHistory: [...this.speedHistory],
      },
    };
  }

  private broadcastState(): void {
    this.emit('state', this.getSnapshot());
  }

  private updateLiveMetricsAndBroadcast(): void {
    const now = Date.now();
    let totalGlobalSpeed = 0;

    for (const [id, task] of this.activeTasks.entries()) {
      const item = task.item;
      if (!item || item.status !== 'downloading') continue;

      const windowElapsedSec = Math.max(0.2, (now - task.windowStart) / 1000);
      const speedBps = Math.round(task.bytesInWindow / windowElapsedSec);
      totalGlobalSpeed += speedBps;

      if (now - task.windowStart >= 1000) {
        task.windowStart = now;
        task.bytesInWindow = 0;
      }

      const totalElapsedSec = Math.max(0.5, (now - task.startedAt) / 1000);
      const avgSpeedBps = Math.round(item.downloadedBytes / totalElapsedSec);
      const remaining = item.totalBytes > 0 ? Math.max(0, item.totalBytes - item.downloadedBytes) : 0;
      const etaSeconds =
        item.totalBytes > 0 && speedBps > 0 ? Math.ceil(remaining / speedBps) : null;

      item.speedBps = speedBps;
      item.avgSpeedBps = avgSpeedBps;
      item.etaSeconds = etaSeconds;
      item.updatedAt = new Date().toISOString();

      this.db.updateDownload(item);
      task.lastPersistAt = now;
    }

    this.speedHistory.push(totalGlobalSpeed);
    if (this.speedHistory.length > 24) {
      this.speedHistory.shift();
    }

    if (this.activeTasks.size > 0 || totalGlobalSpeed > 0) {
      this.broadcastState();
    }
  }

  private resolveDestinationPaths(categoryName: string, filename: string, settings: AppSettings): {
    destinationDir: string;
    filePath: string;
  } {
    const categories = this.db.listCategories();
    const matchedCat = categories.find((c) => c.name === categoryName);
    const folderName = settings.download.autoOrganizeByCategory
      ? sanitizeFolderName(matchedCat?.folderName || categoryName || 'Other')
      : '';

    const destinationDir = folderName
      ? resolveSafePath(this.db.downloadsRoot, folderName)
      : this.db.downloadsRoot;
    fs.mkdirSync(destinationDir, { recursive: true });

    let safeName = sanitizeFilename(filename);
    let candidate = resolveSafePath(destinationDir, safeName);

    // Avoid silently clobbering existing completed file on disk
    if (fs.existsSync(candidate)) {
      const ext = path.extname(safeName);
      const stem = path.basename(safeName, ext);
      let counter = 1;
      while (fs.existsSync(candidate) && counter < 1000) {
        safeName = sanitizeFilename(`${stem} (${counter})${ext}`);
        candidate = resolveSafePath(destinationDir, safeName);
        counter++;
      }
    }

    return { destinationDir, filePath: candidate };
  }

  public async enqueueDownload(input: {
    url: string;
    filename?: string;
    category?: string;
    priority?: DownloadPriority;
    startImmediately?: boolean;
  }): Promise<DownloadItem> {
    await validateRemoteUrl(input.url, this.validationOptions);
    const settings = this.db.getSettings();
    const categories = this.db.listCategories();

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const initialName = sanitizeFilename(
      input.filename || new URL(input.url).pathname.split('/').pop() || 'download.bin'
    );
    const category =
      input.category && input.category !== 'Auto'
        ? input.category
        : detectCategory(initialName, 'application/octet-stream', categories);

    const { destinationDir, filePath } = this.resolveDestinationPaths(category, initialName, settings);

    const item: DownloadItem = {
      id,
      url: input.url.trim(),
      finalUrl: input.url.trim(),
      filename: path.basename(filePath),
      mimeType: 'application/octet-stream',
      category,
      totalBytes: 0,
      downloadedBytes: 0,
      status: 'queued',
      priority: input.priority || 'normal',
      queueOrder: this.db.getNextQueueOrder(),
      supportsRange: false,
      connections: settings.download.connectionsPerDownload,
      segments: [],
      speedBps: 0,
      avgSpeedBps: 0,
      etaSeconds: null,
      errorMessage: null,
      retryCount: 0,
      maxRetries: settings.download.retryCount,
      sha256Actual: null,
      etag: null,
      lastModified: null,
      destinationDir,
      filePath,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    };

    this.db.insertDownload(item);
    this.broadcastState();

    if (input.startImmediately) {
      this.startDownloadNow(id);
    } else {
      this.processQueue();
    }

    return this.db.getDownload(id) || item;
  }

  public startDownloadNow(id: string): void {
    const item = this.db.getDownload(id);
    if (!item) return;
    if (this.activeTasks.has(id)) return;
    this.clearRetryTimer(id);

    this.runDownloadTask(id).catch((err) => {
      console.error(`Download task ${id} unhandled error:`, err);
    });
  }

  public pauseDownload(id: string): void {
    this.clearRetryTimer(id);
    const task = this.activeTasks.get(id);
    const item = task?.item || this.db.getDownload(id);
    if (task) {
      task.controller.abort();
      this.activeTasks.delete(id);
    }

    if (item && (item.status === 'downloading' || item.status === 'analyzing' || item.status === 'queued')) {
      item.status = 'paused';
      item.speedBps = 0;
      item.etaSeconds = null;
      item.updatedAt = new Date().toISOString();
      this.db.updateDownload(item);
      this.broadcastState();
    }
    this.processQueue();
  }

  public resumeDownload(id: string): void {
    const item = this.db.getDownload(id);
    if (!item) return;
    if (item.status === 'completed') return;

    this.clearRetryTimer(id);
    item.status = 'queued';
    item.errorMessage = null;
    item.updatedAt = new Date().toISOString();
    this.db.updateDownload(item);
    this.broadcastState();

    if (this.queueRunning && !this.queuePaused) {
      this.processQueue();
    } else {
      this.startDownloadNow(id);
    }
  }

  public cancelDownload(id: string): void {
    this.clearRetryTimer(id);
    const task = this.activeTasks.get(id);
    if (task) {
      task.controller.abort();
      this.activeTasks.delete(id);
    }
    this.cleanupTempFiles(id);

    const item = this.db.getDownload(id);
    if (item) {
      item.status = 'canceled';
      item.speedBps = 0;
      item.etaSeconds = null;
      item.downloadedBytes = 0;
      item.segments = [];
      item.updatedAt = new Date().toISOString();
      this.db.updateDownload(item);
      this.broadcastState();
    }
    this.processQueue();
  }

  public restartDownload(id: string): void {
    this.clearRetryTimer(id);
    const task = this.activeTasks.get(id);
    if (task) {
      task.controller.abort();
      this.activeTasks.delete(id);
    }
    this.cleanupTempFiles(id);

    const item = this.db.getDownload(id);
    if (!item) return;

    item.status = 'queued';
    item.downloadedBytes = 0;
    item.segments = [];
    item.speedBps = 0;
    item.avgSpeedBps = 0;
    item.etaSeconds = null;
    item.errorMessage = null;
    item.retryCount = 0;
    item.sha256Actual = null;
    item.completedAt = null;
    item.updatedAt = new Date().toISOString();
    this.db.updateDownload(item);
    this.broadcastState();
    this.startDownloadNow(id);
  }

  public deleteDownload(id: string, deleteFileFromDisk = false): void {
    this.clearRetryTimer(id);
    const task = this.activeTasks.get(id);
    if (task) {
      task.controller.abort();
      this.activeTasks.delete(id);
    }
    this.cleanupTempFiles(id);

    const item = this.db.getDownload(id);
    if (item && deleteFileFromDisk && item.filePath) {
      try {
        const safe = resolveSafePath(this.db.downloadsRoot, path.relative(this.db.downloadsRoot, item.filePath));
        if (fs.existsSync(safe)) {
          fs.unlinkSync(safe);
        }
      } catch {
        // Ignore if file already missing or outside root
      }
    }

    this.db.deleteDownload(id);
    this.broadcastState();
    this.processQueue();
  }

  public renameDownload(id: string, newFilename: string): DownloadItem | null {
    const item = this.db.getDownload(id);
    if (!item) return null;
    const safeName = sanitizeFilename(newFilename, item.filename);
    const newPath = resolveSafePath(item.destinationDir, safeName);

    if (item.status === 'completed' && fs.existsSync(item.filePath) && item.filePath !== newPath) {
      if (fs.existsSync(newPath)) {
        throw new Error('A file with that name already exists in the destination directory.');
      }
      fs.renameSync(item.filePath, newPath);
    }

    item.filename = safeName;
    item.filePath = newPath;
    item.updatedAt = new Date().toISOString();
    this.db.updateDownload(item);
    this.broadcastState();
    return item;
  }

  public updatePriority(id: string, priority: DownloadPriority): DownloadItem | null {
    const item = this.db.getDownload(id);
    if (!item) return null;
    item.priority = priority;
    item.updatedAt = new Date().toISOString();
    this.db.updateDownload(item);
    this.broadcastState();
    return item;
  }

  public reorderQueue(orderedIds: string[]): void {
    orderedIds.forEach((id, idx) => {
      const item = this.db.getDownload(id);
      if (item) {
        item.queueOrder = idx + 1;
        this.db.updateDownload(item);
      }
    });
    this.broadcastState();
  }

  public startQueue(): void {
    this.queueRunning = true;
    this.queuePaused = false;
    this.broadcastState();
    this.processQueue();
  }

  public pauseQueue(): void {
    this.queuePaused = true;
    for (const id of [...this.activeTasks.keys()]) {
      this.pauseDownload(id);
    }
    this.broadcastState();
  }

  public stopQueue(): void {
    this.queueRunning = false;
    this.queuePaused = false;
    for (const id of [...this.activeTasks.keys()]) {
      this.pauseDownload(id);
    }
    this.broadcastState();
  }

  public pauseAll(): void {
    this.pauseQueue();
  }

  public resumeAll(): void {
    const downloads = this.db.listDownloads();
    for (const d of downloads) {
      if (d.status === 'paused') {
        d.status = 'queued';
        d.updatedAt = new Date().toISOString();
        this.db.updateDownload(d);
      }
    }
    this.startQueue();
  }

  public processQueue(): void {
    if (!this.queueRunning || this.queuePaused) return;
    const settings = this.db.getSettings();
    const limit = settings.download.maxSimultaneousDownloads;
    if (this.activeTasks.size >= limit) return;

    const priorityRank: Record<DownloadPriority, number> = { high: 0, normal: 1, low: 2 };
    const queued = this.db
      .listDownloads()
      .filter((d) => d.status === 'queued' && !this.activeTasks.has(d.id))
      .sort((a, b) => {
        const pDiff = priorityRank[a.priority] - priorityRank[b.priority];
        if (pDiff !== 0) return pDiff;
        return a.queueOrder - b.queueOrder;
      });

    const slots = Math.max(0, limit - this.activeTasks.size);
    for (const item of queued.slice(0, slots)) {
      this.startDownloadNow(item.id);
    }
  }

  private clearRetryTimer(id: string): void {
    const existing = this.retryTimers.get(id);
    if (existing) {
      clearTimeout(existing);
      this.retryTimers.delete(id);
    }
  }

  private cleanupTempFiles(id: string): void {
    try {
      const files = fs.readdirSync(this.db.tempRoot);
      for (const f of files) {
        if (f.startsWith(`${id}.part.`)) {
          fs.unlinkSync(path.join(this.db.tempRoot, f));
        }
      }
    } catch {
      // ignore cleanup errors
    }
  }

  private evaluateSchedules(): void {
    const rules: ScheduleRule[] = this.db.listSchedules();
    if (rules.length === 0) return;

    const now = new Date();
    const day = now.getDay();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const todayStr = now.toISOString().slice(0, 10);

    for (const rule of rules) {
      if (!rule.enabled) continue;
      if (!rule.daily && !rule.days.includes(day)) continue;

      if (hhmm >= rule.startTime && hhmm < rule.endTime) {
        if (rule.lastTriggeredDate !== `${todayStr}:${rule.action}`) {
          rule.lastTriggeredDate = `${todayStr}:${rule.action}`;
          this.db.upsertSchedule(rule);
          if (rule.action === 'start_queue') {
            this.startQueue();
          } else if (rule.action === 'pause_queue') {
            this.pauseQueue();
          }
          this.db.addNotification({
            id: `notif-sched-${Date.now()}`,
            type: 'info',
            title: `Schedule Triggered: ${rule.name}`,
            message: rule.action === 'start_queue' ? 'Queue automatically started.' : 'Queue automatically paused.',
            read: false,
            createdAt: new Date().toISOString(),
          });
          this.broadcastState();
        }
      }
    }
  }

  private async runDownloadTask(id: string): Promise<void> {
    const item = this.db.getDownload(id);
    if (!item) return;

    const settings = this.db.getSettings();
    const controller = new AbortController();
    const task: ActiveTask = {
      id,
      item,
      controller,
      startedAt: Date.now(),
      bytesInWindow: 0,
      windowStart: Date.now(),
      lastPersistAt: Date.now(),
    };
    this.activeTasks.set(id, task);

    try {
      item.status = 'analyzing';
      item.errorMessage = null;
      item.updatedAt = new Date().toISOString();
      this.db.updateDownload(item);
      this.broadcastState();

      const probe = await probeRemoteUrl(item.url, {
        userAgent: settings.network.userAgent,
        timeoutMs: settings.network.connectionTimeoutMs,
        validation: this.validationOptions,
      });

      if (controller.signal.aborted) return;

      const categories = this.db.listCategories();
      const detectedCat = detectCategory(probe.filename, probe.mimeType, categories);
      const isFirstAnalysis = item.totalBytes === 0 && item.downloadedBytes === 0;

      item.finalUrl = probe.finalUrl;
      item.mimeType = probe.mimeType;
      item.supportsRange = probe.supportsRange;
      item.etag = probe.etag;
      item.lastModified = probe.lastModified;

      if (isFirstAnalysis) {
        item.totalBytes = probe.totalBytes;
        if (item.category === 'Other' && detectedCat !== 'Other') {
          item.category = detectedCat;
        }
        const resolved = this.resolveDestinationPaths(item.category, probe.filename, settings);
        item.filename = path.basename(resolved.filePath);
        item.destinationDir = resolved.destinationDir;
        item.filePath = resolved.filePath;
      }

      // Build or validate segments
      const canSegment =
        item.supportsRange &&
        item.totalBytes >= 512 * 1024 &&
        settings.download.connectionsPerDownload > 1;

      const targetConnections = canSegment ? settings.download.connectionsPerDownload : 1;

      if (item.segments.length === 0 || (!item.supportsRange && item.downloadedBytes > 0)) {
        if (!item.supportsRange) {
          this.cleanupTempFiles(id);
          item.downloadedBytes = 0;
        }
        item.connections = targetConnections;
        item.segments = this.buildSegments(item.totalBytes, targetConnections);
      } else {
        // Reconcile segment downloaded bytes with actual .part files on disk
        let sum = 0;
        for (const seg of item.segments) {
          const partPath = path.join(this.db.tempRoot, `${id}.part.${seg.index}`);
          if (fs.existsSync(partPath)) {
            const actualSize = fs.statSync(partPath).size;
            const maxLen = seg.end >= seg.start ? seg.end - seg.start + 1 : actualSize;
            seg.downloaded = Math.min(actualSize, maxLen);
            seg.completed = seg.end >= seg.start && seg.downloaded >= maxLen;
          } else {
            seg.downloaded = 0;
            seg.completed = false;
          }
          sum += seg.downloaded;
        }
        item.downloadedBytes = sum;
      }

      item.status = 'downloading';
      item.updatedAt = new Date().toISOString();
      this.db.updateDownload(item);
      this.broadcastState();

      // Execute segment transfers
      if (canSegment) {
        await Promise.all(
          item.segments
            .filter((seg) => !seg.completed)
            .map((seg) => this.downloadSegment(item, seg, task, settings))
        );
      } else {
        const singleSeg = item.segments[0] || {
          index: 0,
          start: 0,
          end: item.totalBytes > 0 ? item.totalBytes - 1 : -1,
          downloaded: 0,
          completed: false,
        };
        item.segments = [singleSeg];
        if (!singleSeg.completed) {
          await this.downloadSegment(item, singleSeg, task, settings);
        }
      }

      if (controller.signal.aborted) {
        const latest = this.db.getDownload(id);
        if (latest && latest.status === 'paused') {
          this.db.updateDownload(item);
          this.broadcastState();
        }
        return;
      }

      // Merge parts atomically into final file and compute SHA-256
      const sha256 = await this.mergeSegmentsAndHash(item);
      this.cleanupTempFiles(id);

      const elapsedSec = Math.max(0.2, (Date.now() - task.startedAt) / 1000);
      item.status = 'completed';
      item.speedBps = 0;
      item.avgSpeedBps = Math.round(item.downloadedBytes / elapsedSec);
      item.etaSeconds = 0;
      item.totalBytes = item.totalBytes || item.downloadedBytes;
      item.sha256Actual = sha256;
      item.completedAt = new Date().toISOString();
      item.updatedAt = item.completedAt;
      this.db.updateDownload(item);

      if (settings.general.notificationsEnabled) {
        this.db.addNotification({
          id: `notif-done-${Date.now()}`,
          type: 'success',
          title: 'Download Completed',
          message: `${item.filename} finished (${this.formatBytesForLog(item.downloadedBytes)}).`,
          url: item.url,
          read: false,
          createdAt: item.completedAt,
        });
      }

      this.activeTasks.delete(id);
      this.broadcastState();
      this.processQueue();
    } catch (err) {
      this.activeTasks.delete(id);
      if (controller.signal.aborted) {
        return;
      }

      const message = err instanceof Error ? err.message : 'Download failed';
      const latest = this.db.getDownload(id) || item;
      const isRetryable =
        latest.retryCount < latest.maxRetries &&
        !/HTTP 404|HTTP 401|HTTP 403|blocked|Invalid URL|traversal/i.test(message);

      if (isRetryable) {
        latest.retryCount += 1;
        latest.status = 'queued';
        latest.speedBps = 0;
        latest.etaSeconds = null;
        latest.errorMessage = `Retry ${latest.retryCount}/${latest.maxRetries}: ${message}`;
        latest.updatedAt = new Date().toISOString();
        this.db.updateDownload(latest);
        this.broadcastState();

        const delayMs = settings.download.retryDelaySec * 1000;
        const timer = setTimeout(() => {
          this.retryTimers.delete(id);
          this.processQueue();
        }, delayMs);
        this.retryTimers.set(id, timer);
      } else {
        latest.status = 'failed';
        latest.speedBps = 0;
        latest.etaSeconds = null;
        latest.errorMessage = message;
        latest.updatedAt = new Date().toISOString();
        this.db.updateDownload(latest);

        if (settings.general.notificationsEnabled) {
          this.db.addNotification({
            id: `notif-err-${Date.now()}`,
            type: 'error',
            title: 'Download Failed',
            message: `${latest.filename}: ${message}`,
            url: latest.url,
            read: false,
            createdAt: latest.updatedAt,
          });
        }
        this.broadcastState();
        this.processQueue();
      }
    }
  }

  private buildSegments(totalBytes: number, connections: number): DownloadSegment[] {
    if (totalBytes <= 0 || connections <= 1) {
      return [
        {
          index: 0,
          start: 0,
          end: totalBytes > 0 ? totalBytes - 1 : -1,
          downloaded: 0,
          completed: false,
        },
      ];
    }

    const count = Math.min(connections, Math.max(1, Math.floor(totalBytes / (256 * 1024))));
    const chunkSize = Math.floor(totalBytes / count);
    const segments: DownloadSegment[] = [];

    for (let i = 0; i < count; i++) {
      const start = i * chunkSize;
      const end = i === count - 1 ? totalBytes - 1 : (i + 1) * chunkSize - 1;
      segments.push({
        index: i,
        start,
        end,
        downloaded: 0,
        completed: false,
      });
    }
    return segments;
  }

  private async downloadSegment(
    item: DownloadItem,
    seg: DownloadSegment,
    task: ActiveTask,
    settings: AppSettings
  ): Promise<void> {
    const partPath = path.join(this.db.tempRoot, `${item.id}.part.${seg.index}`);
    let currentUrl = await validateRemoteUrl(item.finalUrl || item.url, this.validationOptions);
    let redirects = 0;

    while (redirects <= 10) {
      if (task.controller.signal.aborted) return;

      const headers: Record<string, string> = {
        'User-Agent': settings.network.userAgent,
        Accept: '*/*',
      };

      const resumeOffset = seg.start + seg.downloaded;
      const useRange = item.supportsRange && seg.end >= seg.start;
      if (useRange) {
        headers.Range = `bytes=${resumeOffset}-${seg.end}`;
      }

      const result = await this.streamRequest(
        currentUrl,
        headers,
        partPath,
        seg,
        item,
        task,
        settings
      );

      if (result.redirectLocation) {
        const nextRaw = new URL(result.redirectLocation, currentUrl).toString();
        currentUrl = await validateRemoteUrl(nextRaw, this.validationOptions);
        redirects++;
        continue;
      }

      seg.completed = true;
      return;
    }

    throw new Error('Exceeded maximum redirect hops during download.');
  }

  private streamRequest(
    targetUrl: URL,
    headers: Record<string, string>,
    partPath: string,
    seg: DownloadSegment,
    item: DownloadItem,
    task: ActiveTask,
    settings: AppSettings
  ): Promise<{ redirectLocation?: string }> {
    return new Promise((resolve, reject) => {
      const transport = targetUrl.protocol === 'https:' ? https : http;
      const req = transport.request(
        targetUrl,
        {
          method: 'GET',
          headers,
          timeout: settings.network.connectionTimeoutMs,
          signal: task.controller.signal,
        },
        async (res) => {
          const code = res.statusCode || 0;

          if (code >= 300 && code < 400 && res.headers.location) {
            res.resume();
            resolve({ redirectLocation: res.headers.location });
            return;
          }

          if (code < 200 || code >= 300) {
            res.resume();
            reject(new Error(`Server responded with HTTP ${code}`));
            return;
          }

          // If server ignored Range and returned 200 OK on a resume/segmented request, reset part file
          const appendMode = code === 206 && seg.downloaded > 0;
          if (!appendMode && seg.downloaded > 0) {
            seg.downloaded = 0;
          }

          if (item.totalBytes === 0 && res.headers['content-length']) {
            const len = Number(res.headers['content-length']);
            if (Number.isFinite(len) && len > 0) {
              item.totalBytes = len;
            }
          }

          const writeStream = fs.createWriteStream(partPath, {
            flags: appendMode ? 'a' : 'w',
          });

          let streamError: Error | null = null;
          writeStream.on('error', (err) => {
            streamError = err;
            res.destroy(err);
          });

          try {
            for await (const chunk of res) {
              if (task.controller.signal.aborted) break;
              const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);

              if (settings.download.maxSpeedKbps > 0) {
                await this.limiter.consume(
                  buf.length,
                  settings.download.maxSpeedKbps,
                  task.controller.signal
                );
              }
              if (task.controller.signal.aborted) break;

              if (!writeStream.write(buf)) {
                await new Promise<void>((r) => writeStream.once('drain', r));
              }

              seg.downloaded += buf.length;
              task.bytesInWindow += buf.length;
              item.downloadedBytes = item.segments.reduce((s, x) => s + x.downloaded, 0);
            }

            await new Promise<void>((r) => writeStream.end(r));
            if (streamError) {
              reject(streamError);
            } else {
              resolve({});
            }
          } catch (err) {
            writeStream.destroy();
            if (task.controller.signal.aborted) {
              resolve({});
            } else {
              reject(err);
            }
          }
        }
      );

      req.on('timeout', () => {
        req.destroy(new Error(`Transfer timed out after ${settings.network.connectionTimeoutMs}ms`));
      });

      req.on('error', (err) => {
        if (task.controller.signal.aborted) {
          resolve({});
        } else {
          reject(err);
        }
      });

      req.end();
    });
  }

  private async mergeSegmentsAndHash(item: DownloadItem): Promise<string> {
    fs.mkdirSync(path.dirname(item.filePath), { recursive: true });
    const tempFinalPath = `${item.filePath}.harmonai.tmp`;
    const hash = crypto.createHash('sha256');
    const out = fs.createWriteStream(tempFinalPath);

    try {
      const ordered = [...item.segments].sort((a, b) => a.index - b.index);
      for (const seg of ordered) {
        const partPath = path.join(this.db.tempRoot, `${item.id}.part.${seg.index}`);
        if (!fs.existsSync(partPath)) continue;

        await new Promise<void>((resolve, reject) => {
          const inp = fs.createReadStream(partPath);
          inp.on('data', (chunk) => {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            hash.update(buf);
            if (!out.write(buf)) {
              inp.pause();
              out.once('drain', () => inp.resume());
            }
          });
          inp.on('end', resolve);
          inp.on('error', reject);
        });
      }

      await new Promise<void>((resolve) => out.end(resolve));
      fs.renameSync(tempFinalPath, item.filePath);
      return hash.digest('hex');
    } catch (err) {
      out.destroy();
      if (fs.existsSync(tempFinalPath)) {
        fs.unlinkSync(tempFinalPath);
      }
      throw err;
    }
  }

  private formatBytesForLog(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
}
