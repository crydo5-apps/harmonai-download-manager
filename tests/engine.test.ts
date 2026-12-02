import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { probeRemoteUrl } from '../server/analyzer.ts';
import { HarmonDatabase } from '../server/db.ts';
import { DownloadEngine } from '../server/engine.ts';
import { resolveSafePath, sanitizeFilename, validateRemoteUrl } from '../server/security.ts';

async function waitForStatus(
  db: HarmonDatabase,
  id: string,
  expected: string[],
  timeoutMs = 15000
) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const item = db.getDownload(id);
    if (item && expected.includes(item.status)) {
      return item;
    }
    await new Promise((r) => setTimeout(r, 80));
  }
  const current = db.getDownload(id);
  throw new Error(
    `Timed out waiting for status ${expected.join(',')} on ${id}; current=${current?.status} err=${current?.errorMessage}`
  );
}

async function runTests() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'harmonai-test-'));
  const dbPath = path.join(tmpRoot, 'test.db');
  const dlRoot = path.join(tmpRoot, 'downloads');
  const tempRoot = path.join(tmpRoot, 'temp');

  // Create deterministic 1.2 MB binary payload for Range + SHA-256 verification
  const payload = crypto.randomBytes(1200 * 1024);
  const expectedSha256 = crypto.createHash('sha256').update(payload).digest('hex');

  let transientFailures = 0;

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');

    if (reqUrl.pathname === '/redirect') {
      res.writeHead(302, { Location: '/range-file.bin' });
      res.end();
      return;
    }

    if (reqUrl.pathname === '/range-file.bin') {
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', 'attachment; filename="harmonai-sample.bin"');

      const rangeHeader = req.headers.range;
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'Content-Length': String(payload.length) });
        res.end();
        return;
      }

      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (match) {
          const start = Number(match[1]);
          const end = match[2] ? Math.min(payload.length - 1, Number(match[2])) : payload.length - 1;
          const slice = payload.subarray(start, end + 1);
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${payload.length}`,
            'Content-Length': String(slice.length),
          });
          res.end(slice);
          return;
        }
      }

      res.writeHead(200, { 'Content-Length': String(payload.length) });
      res.end(payload);
      return;
    }

    if (reqUrl.pathname === '/no-range.txt') {
      const textBuf = Buffer.from('HarmonAI Single Stream Payload Verified');
      if (req.method === 'HEAD') {
        res.writeHead(405);
        res.end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/plain',
        'Content-Length': String(textBuf.length),
      });
      res.end(textBuf);
      return;
    }

    if (reqUrl.pathname === '/slow-range.bin') {
      res.setHeader('Accept-Ranges', 'bytes');
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'Content-Length': String(payload.length) });
        res.end();
        return;
      }
      const rangeHeader = req.headers.range;
      let start = 0;
      let end = payload.length - 1;
      if (rangeHeader) {
        const m = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (m) {
          start = Number(m[1]);
          end = m[2] ? Math.min(payload.length - 1, Number(m[2])) : payload.length - 1;
        }
      }
      const slice = payload.subarray(start, end + 1);
      res.writeHead(rangeHeader ? 206 : 200, {
        ...(rangeHeader ? { 'Content-Range': `bytes ${start}-${end}/${payload.length}` } : {}),
        'Content-Length': String(slice.length),
      });

      // Stream slowly in 16KB chunks so pause can interrupt cleanly mid-transfer
      let offset = 0;
      const timer = setInterval(() => {
        if (res.destroyed || res.writableEnded) {
          clearInterval(timer);
          return;
        }
        const chunk = slice.subarray(offset, offset + 16384);
        if (chunk.length === 0) {
          clearInterval(timer);
          res.end();
          return;
        }
        res.write(chunk);
        offset += chunk.length;
      }, 45);
      req.on('close', () => clearInterval(timer));
      return;
    }

    if (reqUrl.pathname === '/flaky.txt') {
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'Content-Length': '12' });
        res.end();
        return;
      }
      if (transientFailures < 1) {
        transientFailures++;
        res.writeHead(503);
        res.end('Service Temporarily Unavailable');
        return;
      }
      res.writeHead(200, { 'Content-Length': '12', 'Content-Type': 'text/plain' });
      res.end('RecoveredOK!');
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const db = new HarmonDatabase(dbPath, dlRoot, tempRoot);
  const engine = new DownloadEngine(db, { validation: { allowLoopbackForTests: true } });
  db.updateSettings({ download: { ...db.getSettings().download, retryDelaySec: 1, connectionsPerDownload: 4 } });

  try {
    console.log('1. Testing SSRF URL validation & path traversal security...');
    await assert.rejects(() => validateRemoteUrl('http://127.0.0.1/secret'), /blocked/i);
    await assert.rejects(() => validateRemoteUrl('http://169.254.169.254/latest/meta-data/'), /blocked/i);
    await assert.rejects(() => validateRemoteUrl('http://localhost:3000/'), /blocked/i);
    await assert.rejects(() => validateRemoteUrl('ftp://example.com/file.zip'), /HTTP and HTTPS/i);
    assert.equal(sanitizeFilename('../../CON'), 'file_CON');
    assert.throws(() => resolveSafePath(dlRoot, '..', 'escape.txt'), /traversal/i);

    console.log('2. Testing HTTP redirect probing & Content-Disposition filename detection...');
    const probe = await probeRemoteUrl(`${baseUrl}/redirect`, {
      userAgent: 'HarmonAI-Test/1.0',
      timeoutMs: 5000,
      validation: { allowLoopbackForTests: true },
    });
    assert.equal(probe.filename, 'harmonai-sample.bin');
    assert.equal(probe.totalBytes, payload.length);
    assert.equal(probe.supportsRange, true);

    console.log('3. Testing segmented download & SHA-256 file integrity...');
    const segItem = await engine.enqueueDownload({
      url: `${baseUrl}/redirect`,
      startImmediately: true,
    });
    const doneSeg = await waitForStatus(db, segItem.id, ['completed']);
    assert.equal(doneSeg.sha256Actual, expectedSha256);
    assert.equal(doneSeg.connections, 4);
    assert.equal(fs.readFileSync(doneSeg.filePath).length, payload.length);

    console.log('4. Testing single-stream fallback when Range is unsupported...');
    const singleItem = await engine.enqueueDownload({
      url: `${baseUrl}/no-range.txt`,
      startImmediately: true,
    });
    const doneSingle = await waitForStatus(db, singleItem.id, ['completed']);
    assert.equal(fs.readFileSync(doneSingle.filePath, 'utf8'), 'HarmonAI Single Stream Payload Verified');

    console.log('5. Testing Pause and Resume with Range byte continuation...');
    const slowItem = await engine.enqueueDownload({
      url: `${baseUrl}/slow-range.bin`,
      startImmediately: true,
    });
    await new Promise((r) => setTimeout(r, 140));
    engine.pauseDownload(slowItem.id);
    const pausedState = await waitForStatus(db, slowItem.id, ['paused']);
    assert(pausedState.downloadedBytes > 0 && pausedState.downloadedBytes < payload.length);

    engine.resumeDownload(slowItem.id);
    const resumedDone = await waitForStatus(db, slowItem.id, ['completed']);
    assert.equal(resumedDone.sha256Actual, expectedSha256);

    console.log('6. Testing automatic retry on transient HTTP 503 failure...');
    const flakyItem = await engine.enqueueDownload({
      url: `${baseUrl}/flaky.txt`,
      startImmediately: true,
    });
    const flakyDone = await waitForStatus(db, flakyItem.id, ['completed']);
    assert.equal(fs.readFileSync(flakyDone.filePath, 'utf8'), 'RecoveredOK!');

    console.log('7. Testing SQLite restart recovery of interrupted downloads...');
    const brokenId = crypto.randomUUID();
    db.insertDownload({
      id: brokenId,
      url: `${baseUrl}/range-file.bin`,
      finalUrl: `${baseUrl}/range-file.bin`,
      filename: 'recovered.bin',
      mimeType: 'application/octet-stream',
      category: 'Other',
      totalBytes: payload.length,
      downloadedBytes: 1024,
      status: 'downloading',
      priority: 'normal',
      queueOrder: 99,
      supportsRange: true,
      connections: 2,
      segments: [
        { index: 0, start: 0, end: 600000, downloaded: 1024, completed: false },
        { index: 1, start: 600001, end: payload.length - 1, downloaded: 0, completed: false },
      ],
      speedBps: 50000,
      avgSpeedBps: 50000,
      etaSeconds: 10,
      errorMessage: null,
      retryCount: 0,
      maxRetries: 3,
      sha256Actual: null,
      etag: null,
      lastModified: null,
      destinationDir: dlRoot,
      filePath: path.join(dlRoot, 'recovered.bin'),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      completedAt: null,
    });
    fs.writeFileSync(path.join(tempRoot, `${brokenId}.part.0`), Buffer.alloc(4096));
    const recoveredCount = db.recoverInterruptedDownloads();
    assert.equal(recoveredCount, 1);
    const recoveredRow = db.getDownload(brokenId);
    assert(recoveredRow);
    assert.equal(recoveredRow.downloadedBytes, 4096);
    assert.equal(recoveredRow.status, 'queued');

    console.log('ALL HARMONAI ENGINE TESTS PASSED SUCCESSFULLY.');
  } finally {
    engine.stopBackgroundLoops();
    db.close();
    server.closeAllConnections?.();
    server.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
