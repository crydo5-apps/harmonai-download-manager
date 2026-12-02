import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import type { AnalyzedLink, CategoryRule } from '../src/types/download.ts';
import { sanitizeFilename, validateRemoteUrl, type UrlValidationOptions } from './security.ts';

export interface ProbeResult {
  finalUrl: string;
  filename: string;
  mimeType: string;
  totalBytes: number;
  supportsRange: boolean;
  etag: string | null;
  lastModified: string | null;
  statusCode: number;
}

export function extractUrlsFromText(rawText: string): string[] {
  const matches = rawText.match(/https?:\/\/[^\s<>"'`)\]]+/gi) || [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const match of matches) {
    const trimmed = match.replace(/[.,;:!?]+$/, '');
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      cleaned.push(trimmed);
    }
  }
  return cleaned;
}

export function parseContentDispositionFilename(headerValue?: string | string[]): string | null {
  if (!headerValue) return null;
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!raw) return null;

  // RFC 5987 filename*=UTF-8''...
  const starMatch = raw.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;]+)/i);
  if (starMatch?.[1]) {
    try {
      return decodeURIComponent(starMatch[1].trim().replace(/^["']|["']$/g, ''));
    } catch {
      return starMatch[1].trim().replace(/^["']|["']$/g, '');
    }
  }

  // Standard filename="..."
  const quotedMatch = raw.match(/filename\s*=\s*"([^"]+)"/i);
  if (quotedMatch?.[1]) {
    return quotedMatch[1].trim();
  }

  const unquotedMatch = raw.match(/filename\s*=\s*([^;]+)/i);
  if (unquotedMatch?.[1]) {
    return unquotedMatch[1].trim().replace(/^["']|["']$/g, '');
  }

  return null;
}

export function deriveFilenameFromUrl(targetUrl: string): string {
  try {
    const u = new URL(targetUrl);
    const segments = u.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    if (last) {
      return decodeURIComponent(last);
    }
    return `${u.hostname.replace(/\./g, '_')}.bin`;
  } catch {
    return 'download.bin';
  }
}

export function detectCategory(
  filename: string,
  mimeType: string,
  categories: CategoryRule[]
): string {
  const ext = path.extname(filename).replace(/^\./, '').toLowerCase();
  if (ext) {
    for (const cat of categories) {
      if (cat.extensions.some((e) => e.toLowerCase() === ext)) {
        return cat.name;
      }
    }
  }

  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/')) return 'Images';
  if (mime.startsWith('video/')) return 'Videos';
  if (mime.startsWith('audio/')) return 'Audio';
  if (
    mime.includes('zip') ||
    mime.includes('tar') ||
    mime.includes('gzip') ||
    mime.includes('x-7z') ||
    mime.includes('rar')
  ) {
    return 'Archives';
  }
  if (
    mime.includes('pdf') ||
    mime.startsWith('text/') ||
    mime.includes('wordprocessingml') ||
    mime.includes('spreadsheetml') ||
    mime.includes('json')
  ) {
    return 'Documents';
  }
  if (
    mime.includes('x-msdownload') ||
    mime.includes('x-msi') ||
    mime.includes('debian.binary-package') ||
    mime.includes('x-apple-diskimage')
  ) {
    return 'Software';
  }

  return 'Other';
}

function sendHttpRequestOnce(
  parsedUrl: URL,
  method: 'HEAD' | 'GET',
  headers: Record<string, string>,
  timeoutMs: number
): Promise<{
  statusCode: number;
  headers: http.IncomingHttpHeaders;
}> {
  return new Promise((resolve, reject) => {
    const transport = parsedUrl.protocol === 'https:' ? https : http;
    const req = transport.request(
      parsedUrl,
      {
        method,
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        const result = {
          statusCode: res.statusCode || 0,
          headers: res.headers,
        };
        res.destroy();
        resolve(result);
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`Connection timed out after ${timeoutMs}ms`));
    });

    req.on('error', (err) => {
      reject(err);
    });

    req.end();
  });
}

export async function probeRemoteUrl(
  rawUrl: string,
  options: {
    userAgent: string;
    timeoutMs: number;
    validation?: UrlValidationOptions;
  }
): Promise<ProbeResult> {
  let currentUrl = await validateRemoteUrl(rawUrl, options.validation);
  let redirects = 0;

  while (redirects <= 10) {
    const baseHeaders: Record<string, string> = {
      'User-Agent': options.userAgent,
      Accept: '*/*',
    };

    let res = await sendHttpRequestOnce(currentUrl, 'HEAD', baseHeaders, options.timeoutMs);

    // Follow redirects with SSRF validation on every hop
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      const nextRaw = new URL(res.headers.location, currentUrl).toString();
      currentUrl = await validateRemoteUrl(nextRaw, options.validation);
      redirects++;
      continue;
    }

    // Fallback to Range GET 0-0 if HEAD is blocked/unsupported or hides length/range
    if (
      res.statusCode === 405 ||
      res.statusCode === 403 ||
      res.statusCode === 501 ||
      (!res.headers['content-length'] && !res.headers['accept-ranges'])
    ) {
      const getRes = await sendHttpRequestOnce(
        currentUrl,
        'GET',
        { ...baseHeaders, Range: 'bytes=0-0' },
        options.timeoutMs
      );

      if (getRes.statusCode >= 300 && getRes.statusCode < 400 && getRes.headers.location) {
        const nextRaw = new URL(getRes.headers.location, currentUrl).toString();
        currentUrl = await validateRemoteUrl(nextRaw, options.validation);
        redirects++;
        continue;
      }

      if (getRes.statusCode >= 200 && getRes.statusCode < 400) {
        res = getRes;
      }
    }

    if (res.statusCode >= 400) {
      throw new Error(`Remote server returned HTTP ${res.statusCode}`);
    }

    let totalBytes = 0;
    const contentRange = res.headers['content-range'];
    if (typeof contentRange === 'string') {
      const m = contentRange.match(/bytes\s+\d+-\d+\/(\d+)/i);
      if (m?.[1]) {
        totalBytes = Number(m[1]);
      }
    }
    if (!totalBytes && res.headers['content-length']) {
      const len = Number(res.headers['content-length']);
      if (Number.isFinite(len) && len > 0) {
        totalBytes = len;
      }
    }

    const acceptRanges = String(res.headers['accept-ranges'] || '').toLowerCase();
    const supportsRange =
      res.statusCode === 206 || acceptRanges.includes('bytes');

    const dispName = parseContentDispositionFilename(res.headers['content-disposition']);
    const rawName = dispName || deriveFilenameFromUrl(currentUrl.toString());
    const filename = sanitizeFilename(rawName);

    const mimeType = String(res.headers['content-type'] || 'application/octet-stream')
      .split(';')[0]
      .trim();

    return {
      finalUrl: currentUrl.toString(),
      filename,
      mimeType,
      totalBytes,
      supportsRange,
      etag: typeof res.headers.etag === 'string' ? res.headers.etag : null,
      lastModified:
        typeof res.headers['last-modified'] === 'string' ? res.headers['last-modified'] : null,
      statusCode: res.statusCode,
    };
  }

  throw new Error('Exceeded maximum redirect limit (10).');
}

export async function analyzeBatchUrls(
  urls: string[],
  existingUrls: Set<string>,
  categories: CategoryRule[],
  options: {
    userAgent: string;
    timeoutMs: number;
    validation?: UrlValidationOptions;
  }
): Promise<AnalyzedLink[]> {
  const results = await Promise.all(
    urls.map(async (url): Promise<AnalyzedLink> => {
      const id = crypto.randomUUID();
      let hostname = 'Package';
      try {
        hostname = new URL(url).hostname;
      } catch {
        // fallback
      }

      try {
        const probe = await probeRemoteUrl(url, options);
        const category = detectCategory(probe.filename, probe.mimeType, categories);
        return {
          id,
          url,
          finalUrl: probe.finalUrl,
          filename: probe.filename,
          mimeType: probe.mimeType,
          category,
          totalBytes: probe.totalBytes,
          supportsRange: probe.supportsRange,
          packageName: hostname,
          isDuplicate: existingUrls.has(url) || existingUrls.has(probe.finalUrl),
          reachable: true,
          statusCode: probe.statusCode,
          error: null,
        };
      } catch (err) {
        const fallbackName = sanitizeFilename(deriveFilenameFromUrl(url));
        return {
          id,
          url,
          finalUrl: url,
          filename: fallbackName,
          mimeType: 'application/octet-stream',
          category: detectCategory(fallbackName, 'application/octet-stream', categories),
          totalBytes: 0,
          supportsRange: false,
          packageName: hostname,
          isDuplicate: existingUrls.has(url),
          reachable: false,
          statusCode: null,
          error: err instanceof Error ? err.message : 'Unable to analyze URL',
        };
      }
    })
  );

  return results;
}
