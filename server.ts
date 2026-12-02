import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { analyzeBatchUrls, extractUrlsFromText } from './server/analyzer.ts';
import { HarmonDatabase } from './server/db.ts';
import { DownloadEngine } from './server/engine.ts';
import { resolveSafePath, sanitizeFolderName } from './server/security.ts';
import type { DownloadPriority, DownloadStatus } from './src/types/download.ts';

const PORT = Number(process.env.PORT || 3000);

async function bootstrap() {
  const db = new HarmonDatabase();
  const engine = new DownloadEngine(db);
  engine.startBackgroundLoops();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'harmonai-download-manager' });
  });

  app.get('/api/state', (_req, res) => {
    res.json(engine.getSnapshot());
  });

  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendSnapshot = (snapshot: unknown) => {
      res.write(`event: state\ndata: ${JSON.stringify(snapshot)}\n\n`);
    };

    sendSnapshot(engine.getSnapshot());

    const onState = (snapshot: unknown) => {
      sendSnapshot(snapshot);
    };

    engine.on('state', onState);

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      engine.off('state', onState);
    });
  });

  app.post('/api/analyze', async (req, res) => {
    try {
      const { text, url } = req.body as { text?: string; url?: string };
      const raw = typeof text === 'string' && text.trim() ? text : typeof url === 'string' ? url : '';
      const urls = extractUrlsFromText(raw);

      if (urls.length === 0) {
        res.status(400).json({ error: 'No valid HTTP or HTTPS URLs were found in the input.' });
        return;
      }

      const settings = db.getSettings();
      const categories = db.listCategories();
      const existing = new Set<string>();
      for (const d of db.listDownloads()) {
        existing.add(d.url);
        existing.add(d.finalUrl);
      }

      const analyzed = await analyzeBatchUrls(urls.slice(0, 50), existing, categories, {
        userAgent: settings.network.userAgent,
        timeoutMs: settings.network.connectionTimeoutMs,
      });

      res.json({ links: analyzed });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to analyze URL(s).',
      });
    }
  });

  app.post('/api/downloads', async (req, res) => {
    try {
      const body = req.body as {
        items?: Array<{
          url: string;
          filename?: string;
          category?: string;
          priority?: DownloadPriority;
        }>;
        url?: string;
        filename?: string;
        category?: string;
        priority?: DownloadPriority;
        startImmediately?: boolean;
      };

      const startImmediately = Boolean(body.startImmediately);
      const inputs = Array.isArray(body.items) && body.items.length > 0
        ? body.items
        : body.url
          ? [{
              url: body.url,
              filename: body.filename,
              category: body.category,
              priority: body.priority,
            }]
          : [];

      if (inputs.length === 0) {
        res.status(400).json({ error: 'Provide at least one download URL.' });
        return;
      }

      const created = [];
      for (const entry of inputs.slice(0, 50)) {
        const item = await engine.enqueueDownload({
          url: entry.url,
          filename: entry.filename,
          category: entry.category,
          priority: entry.priority,
          startImmediately,
        });
        created.push(item);
      }

      res.status(201).json({ downloads: created, snapshot: engine.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to add download.',
      });
    }
  });

  app.post('/api/downloads/:id/pause', (req, res) => {
    engine.pauseDownload(req.params.id);
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.post('/api/downloads/:id/resume', (req, res) => {
    engine.resumeDownload(req.params.id);
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.post('/api/downloads/:id/cancel', (req, res) => {
    engine.cancelDownload(req.params.id);
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.post('/api/downloads/:id/restart', (req, res) => {
    engine.restartDownload(req.params.id);
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.patch('/api/downloads/:id', (req, res) => {
    try {
      const { filename, priority } = req.body as {
        filename?: string;
        priority?: DownloadPriority;
      };
      if (typeof filename === 'string' && filename.trim()) {
        engine.renameDownload(req.params.id, filename.trim());
      }
      if (priority === 'high' || priority === 'normal' || priority === 'low') {
        engine.updatePriority(req.params.id, priority);
      }
      res.json({ snapshot: engine.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to update download.',
      });
    }
  });

  app.delete('/api/downloads/:id', (req, res) => {
    const deleteFile = req.query.deleteFile === 'true';
    engine.deleteDownload(req.params.id, deleteFile);
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.get('/api/downloads/:id/file', (req, res) => {
    const item = db.getDownload(req.params.id);
    if (!item || item.status !== 'completed') {
      res.status(404).json({ error: 'Completed file not found.' });
      return;
    }

    try {
      const safeFile = resolveSafePath(
        db.downloadsRoot,
        path.relative(db.downloadsRoot, item.filePath)
      );
      if (!fs.existsSync(safeFile)) {
        res.status(404).json({ error: 'Downloaded file no longer exists on disk.' });
        return;
      }
      res.download(safeFile, item.filename);
    } catch {
      res.status(403).json({ error: 'Access denied.' });
    }
  });

  app.post('/api/queue/start', (_req, res) => {
    engine.startQueue();
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.post('/api/queue/pause', (_req, res) => {
    engine.pauseQueue();
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.post('/api/queue/stop', (_req, res) => {
    engine.stopQueue();
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.post('/api/queue/pause-all', (_req, res) => {
    engine.pauseAll();
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.post('/api/queue/resume-all', (_req, res) => {
    engine.resumeAll();
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.post('/api/queue/reorder', (req, res) => {
    const { orderedIds } = req.body as { orderedIds?: string[] };
    if (Array.isArray(orderedIds)) {
      engine.reorderQueue(orderedIds);
    }
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.post('/api/categories', (req, res) => {
    const { name, folderName, extensions } = req.body as {
      name?: string;
      folderName?: string;
      extensions?: string[];
    };
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const cleanName = name.trim().slice(0, 40);
    const cleanFolder = sanitizeFolderName(folderName || cleanName);
    const cleanExt = Array.isArray(extensions)
      ? extensions.map((e) => e.trim().replace(/^\./, '').toLowerCase()).filter(Boolean)
      : [];

    db.upsertCategory({
      id: `cat-${crypto.randomUUID()}`,
      name: cleanName,
      folderName: cleanFolder,
      extensions: cleanExt,
      isDefault: false,
    });
    res.status(201).json({ snapshot: engine.getSnapshot() });
  });

  app.delete('/api/categories/:id', (req, res) => {
    db.deleteCategory(req.params.id);
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.post('/api/schedules', (req, res) => {
    const { id, name, enabled, startTime, endTime, days, action, daily } = req.body as {
      id?: string;
      name?: string;
      enabled?: boolean;
      startTime?: string;
      endTime?: string;
      days?: number[];
      action?: 'start_queue' | 'pause_queue';
      daily?: boolean;
    };

    if (!name || !startTime || !endTime) {
      res.status(400).json({ error: 'Schedule name, startTime, and endTime are required.' });
      return;
    }

    db.upsertSchedule({
      id: id || `sched-${crypto.randomUUID()}`,
      name: name.trim().slice(0, 60),
      enabled: enabled ?? true,
      startTime,
      endTime,
      days: Array.isArray(days) ? days : [0, 1, 2, 3, 4, 5, 6],
      action: action === 'pause_queue' ? 'pause_queue' : 'start_queue',
      daily: daily ?? true,
      lastTriggeredDate: null,
    });
    res.status(201).json({ snapshot: engine.getSnapshot() });
  });

  app.patch('/api/schedules/:id', (req, res) => {
    const existing = db.listSchedules().find((s) => s.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Schedule not found.' });
      return;
    }
    const { enabled, name, startTime, endTime, action, daily, days } = req.body as Partial<typeof existing>;
    db.upsertSchedule({
      ...existing,
      enabled: enabled ?? existing.enabled,
      name: name ?? existing.name,
      startTime: startTime ?? existing.startTime,
      endTime: endTime ?? existing.endTime,
      action: action ?? existing.action,
      daily: daily ?? existing.daily,
      days: days ?? existing.days,
    });
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.delete('/api/schedules/:id', (req, res) => {
    db.deleteSchedule(req.params.id);
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.put('/api/settings', (req, res) => {
    const updated = db.updateSettings(req.body || {});
    res.json({ settings: updated, snapshot: engine.getSnapshot() });
  });

  app.post('/api/notifications/read-all', (_req, res) => {
    db.markAllNotificationsRead();
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.post('/api/notifications/clipboard', (req, res) => {
    const { url } = req.body as { url?: string };
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      db.addNotification({
        id: `notif-clip-${Date.now()}`,
        type: 'clipboard',
        title: 'Link Detected in Clipboard',
        message: url,
        url,
        read: false,
        createdAt: new Date().toISOString(),
      });
    }
    res.json({ snapshot: engine.getSnapshot() });
  });

  app.post('/api/history/clear', (req, res) => {
    const { statuses } = req.body as { statuses?: DownloadStatus[] };
    const allowed: DownloadStatus[] = ['completed', 'failed', 'canceled'];
    const target = Array.isArray(statuses)
      ? statuses.filter((s) => allowed.includes(s))
      : allowed;
    const removed = db.clearHistory(target.length > 0 ? target : allowed);
    res.json({ removed, snapshot: engine.getSnapshot() });
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HarmonAI Download Manager running at http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start HarmonAI Download Manager:', err);
  process.exit(1);
});
