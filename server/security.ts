import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';

export interface UrlValidationOptions {
  allowLoopbackForTests?: boolean;
}

const WINDOWS_RESERVED_NAMES = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    num = (num << 8) | n;
  }
  return num >>> 0;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 like ::ffff:127.0.0.1
  if (ip.toLowerCase().startsWith('::ffff:')) {
    return isPrivateOrReservedIp(ip.slice(7));
  }

  const version = net.isIP(ip);
  if (version === 4) {
    const val = ipv4ToInt(ip);
    if (val === null) return true;
    const ranges: Array<[number, number]> = [
      [0x00000000, 0x00ffffff], // 0.0.0.0/8 ("this" network)
      [0x0a000000, 0x0affffff], // 10.0.0.0/8 (RFC1918)
      [0x64400000, 0x647fffff], // 100.64.0.0/10 (CGNAT)
      [0x7f000000, 0x7fffffff], // 127.0.0.0/8 (Loopback)
      [0xa9fe0000, 0xa9feffff], // 169.254.0.0/16 (Link-local / Cloud Metadata)
      [0xac100000, 0xac1fffff], // 172.16.0.0/12 (RFC1918)
      [0xc0000000, 0xc00000ff], // 192.0.0.0/24
      [0xc0a80000, 0xc0a8ffff], // 192.168.0.0/16 (RFC1918)
      [0xc6120000, 0xc613ffff], // 198.18.0.0/15 (Benchmarking)
      [0xe0000000, 0xffffffff], // Multicast / Reserved
    ];
    return ranges.some(([start, end]) => val >= start && val <= end);
  }

  if (version === 6) {
    const normalized = ip.toLowerCase();
    if (normalized === '::' || normalized === '::1') return true;
    // fc00::/7 (Unique Local Addresses)
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    // fe80::/10 (Link-local)
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true;
    }
    // ff00::/8 (Multicast)
    if (normalized.startsWith('ff')) return true;
    return false;
  }

  return true;
}

export async function validateRemoteUrl(
  rawUrl: string,
  options: UrlValidationOptions = {}
): Promise<URL> {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    throw new Error('URL must be a non-empty string.');
  }

  const trimmed = rawUrl.trim();
  if (trimmed.length > 4096) {
    throw new Error('URL exceeds maximum allowed length.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL syntax.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS protocols are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded credentials are not allowed.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw new Error('URL is missing a valid hostname.');
  }

  if (!options.allowLoopbackForTests) {
    if (
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      throw new Error('Local and internal hostnames are blocked for security.');
    }

    if (net.isIP(hostname) !== 0) {
      if (isPrivateOrReservedIp(hostname)) {
        throw new Error('Private, loopback, and link-local IP addresses are blocked.');
      }
      return parsed;
    }

    try {
      const addresses = await dns.lookup(hostname, { all: true, verbatim: true });
      if (!addresses || addresses.length === 0) {
        throw new Error('Could not resolve target hostname.');
      }
      for (const entry of addresses) {
        if (isPrivateOrReservedIp(entry.address)) {
          throw new Error('Target hostname resolves to a restricted network address.');
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('restricted')) {
        throw err;
      }
      throw new Error(`DNS resolution failed for ${hostname}.`);
    }
  }

  return parsed;
}

export function sanitizeFilename(rawName: string, fallback = 'download.bin'): string {
  const base = path.basename(rawName || fallback).replace(/[\u0000-\u001f\u007f]/g, '');
  let cleaned = base
    .replace(/[<>:"/\\|?*]+/g, '_')
    .replace(/\.\.+/g, '.')
    .trim()
    .replace(/^\.+/, '');

  if (!cleaned) {
    cleaned = fallback;
  }

  const ext = path.extname(cleaned);
  const stem = path.basename(cleaned, ext);
  if (WINDOWS_RESERVED_NAMES.has(stem.toUpperCase())) {
    cleaned = `file_${cleaned}`;
  }

  if (cleaned.length > 180) {
    const truncatedStem = stem.slice(0, Math.max(16, 180 - ext.length));
    cleaned = `${truncatedStem}${ext}`;
  }

  return cleaned;
}

export function sanitizeFolderName(rawFolder: string): string {
  const cleaned = rawFolder
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"/\\|?*.]+/g, '')
    .trim();
  if (!cleaned || WINDOWS_RESERVED_NAMES.has(cleaned.toUpperCase())) {
    return 'Other';
  }
  return cleaned.slice(0, 64);
}

export function resolveSafePath(baseDir: string, ...segments: string[]): string {
  const normalizedBase = path.resolve(baseDir);
  const target = path.resolve(normalizedBase, ...segments);
  if (target !== normalizedBase && !target.startsWith(normalizedBase + path.sep)) {
    throw new Error('Path traversal attempt blocked.');
  }
  return target;
}
