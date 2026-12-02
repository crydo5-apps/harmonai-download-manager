import { useEffect, useMemo, useRef, useState } from 'react';
import type { DownloadItem } from '../types/download';
import { formatBytes, formatSpeed } from '../utils/format';

export type DatastreamScope =
  | 'dashboard'
  | 'all'
  | 'active'
  | 'completed'
  | 'failed'
  | 'paused';

interface DatastreamFlowProps {
  downloads: DownloadItem[];
  activeSpeedBps: number;
  scope?: DatastreamScope;
  onSelectDownload?: (item: DownloadItem) => void;
  onOpenLinkGrabber?: () => void;
}

interface NodeLayout {
  id: string;
  label: string;
  sublabel: string;
  pct: number;
  x: number;
  y: number;
  h: number;
  barColor: string;
  downloadItem?: DownloadItem;
}

interface RibbonBand {
  x1: number;
  y1Top: number;
  y1Bot: number;
  x2: number;
  y2Top: number;
  y2Bot: number;
  fill: string;
  particleColor: string;
}

interface StreamParticle {
  bandIdx: number;
  t: number;
  laneOffset: number;
  speed: number;
  radius: number;
}

const SCOPE_HEADINGS: Record<DatastreamScope, { kicker: string; title: string }> = {
  dashboard: {
    kicker: 'Live Transfer Stream',
    title: 'Individual Downloads, Source Hosts & Transfer Progress',
  },
  all: {
    kicker: 'Live Stream · All Downloads',
    title: 'Individual Files by Source Host, Size & Transfer State',
  },
  active: {
    kicker: 'Live Stream · Active Downloads',
    title: 'Individual Active Transfers, Live Speeds & Completion Flow',
  },
  completed: {
    kicker: 'Live Stream · Completed Downloads',
    title: 'Completed Files by Origin Host & Verified Volume',
  },
  failed: {
    kicker: 'Live Stream · Failed Downloads',
    title: 'Failed Files by Origin Host & Error State',
  },
  paused: {
    kicker: 'Live Stream · Paused Downloads',
    title: 'Paused Files, Retained Progress & Resumable State',
  },
};

function getHostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Direct URL';
  }
}

function getStatusColor(status: DownloadItem['status']): { fill: string; particle: string; bar: string } {
  switch (status) {
    case 'downloading':
    case 'analyzing':
      return {
        fill: 'rgba(0, 213, 255, 0.14)',
        particle: '#00D5FF',
        bar: '#00D5FF',
      };
    case 'completed':
      return {
        fill: 'rgba(148, 163, 184, 0.10)',
        particle: '#38BDF8',
        bar: '#E2F6FF',
      };
    case 'paused':
    case 'queued':
      return {
        fill: 'rgba(129, 140, 248, 0.16)',
        particle: '#818CF8',
        bar: '#818CF8',
      };
    case 'failed':
    case 'canceled':
      return {
        fill: 'rgba(251, 113, 133, 0.18)',
        particle: '#FB7185',
        bar: '#FB7185',
      };
  }
}

export function DatastreamFlow({
  downloads,
  activeSpeedBps,
  scope = 'dashboard',
  onSelectDownload,
  onOpenLinkGrabber,
}: DatastreamFlowProps) {
  const [metricMode, setMetricMode] = useState<'progress' | 'bytes'>('progress');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const scopedDownloads = useMemo(() => {
    const filtered =
      scope === 'active'
        ? downloads.filter((d) => d.status === 'downloading' || d.status === 'analyzing')
        : scope === 'completed'
          ? downloads.filter((d) => d.status === 'completed')
          : scope === 'failed'
            ? downloads.filter((d) => d.status === 'failed')
            : scope === 'paused'
              ? downloads.filter((d) => d.status === 'paused')
              : downloads;

    // Sort active/downloading first, then queued/paused, then newest
    const rank: Record<DownloadItem['status'], number> = {
      downloading: 0,
      analyzing: 1,
      queued: 2,
      paused: 3,
      failed: 4,
      completed: 5,
      canceled: 6,
    };

    return [...filtered].sort((a, b) => rank[a.status] - rank[b.status]);
  }, [downloads, scope]);

  const flowData = useMemo(() => {
    if (scopedDownloads.length === 0) {
      return null;
    }

    const visibleItems = scopedDownloads.slice(0, 7);
    const overflowItems = scopedDownloads.slice(7);

    const valOf = (d: DownloadItem) => {
      if (metricMode === 'bytes') {
        return Math.max(1024, d.totalBytes || d.downloadedBytes || 1024);
      }
      if (d.status === 'downloading' && d.speedBps > 0) {
        return Math.max(20, Math.min(100, d.speedBps / 10240));
      }
      return d.totalBytes > 0
        ? Math.max(15, (d.downloadedBytes / d.totalBytes) * 100)
        : 30;
    };

    const totalMetric = Math.max(
      1,
      scopedDownloads.reduce((s, d) => s + valOf(d), 0)
    );

    // Column 1: Actual Source Hosts of these downloads
    const hostMap = new Map<string, { val: number; count: number }>();
    for (const d of scopedDownloads) {
      const host = getHostLabel(d.finalUrl || d.url);
      const prev = hostMap.get(host) || { val: 0, count: 0 };
      hostMap.set(host, { val: prev.val + valOf(d), count: prev.count + 1 });
    }
    const hostEntries = Array.from(hostMap.entries())
      .sort((a, b) => b[1].val - a[1].val)
      .slice(0, 5);

    const sourcesRaw = hostEntries.map(([host, info]) => ({
      id: `host-${host}`,
      label: host.length > 20 ? `${host.slice(0, 18)}…` : host,
      sublabel: `${info.count} file${info.count === 1 ? '' : 's'}`,
      val: info.val,
      barColor: '#E2F6FF',
    }));

    // Column 2: Individual Downloads (exact filenames + live progress / speed / size)
    const midRaw = visibleItems.map((d) => {
      const pct =
        d.status === 'completed'
          ? 100
          : d.totalBytes > 0
            ? Math.min(100, (d.downloadedBytes / d.totalBytes) * 100)
            : 0;
      const sublabel =
        d.status === 'downloading'
          ? `${pct.toFixed(0)}% · ${formatSpeed(d.speedBps)}`
          : metricMode === 'bytes'
            ? `${formatBytes(d.downloadedBytes)} / ${d.totalBytes > 0 ? formatBytes(d.totalBytes) : '?'}`
            : `${pct.toFixed(0)}% · ${d.status}`;
      const colors = getStatusColor(d.status);
      return {
        id: `dl-${d.id}`,
        label: d.filename.length > 22 ? `${d.filename.slice(0, 20)}…` : d.filename,
        sublabel,
        val: valOf(d),
        barColor: colors.bar,
        downloadItem: d,
      };
    });

    if (overflowItems.length > 0) {
      midRaw.push({
        id: 'dl-overflow',
        label: `+${overflowItems.length} more files`,
        sublabel: `${formatBytes(overflowItems.reduce((s, d) => s + d.downloadedBytes, 0))}`,
        val: overflowItems.reduce((s, d) => s + valOf(d), 0),
        barColor: '#9AAFC8',
        downloadItem: undefined as unknown as DownloadItem,
      });
    }

    // Column 3: Status Buckets present in this view
    const statusBuckets: Array<{
      id: string;
      label: string;
      statuses: DownloadItem['status'][];
      barColor: string;
    }> = [
      { id: 'st-active', label: 'Downloading', statuses: ['downloading', 'analyzing'], barColor: '#00D5FF' },
      { id: 'st-done', label: 'Completed', statuses: ['completed'], barColor: '#E2F6FF' },
      { id: 'st-wait', label: 'Queued / Paused', statuses: ['queued', 'paused'], barColor: '#818CF8' },
      { id: 'st-err', label: 'Failed / Canceled', statuses: ['failed', 'canceled'], barColor: '#FB7185' },
    ];

    const outcomesRaw = statusBuckets
      .map((b) => {
        const matched = scopedDownloads.filter((d) => b.statuses.includes(d.status));
        const val = matched.reduce((s, d) => s + valOf(d), 0);
        const totalBytes = matched.reduce((s, d) => s + d.downloadedBytes, 0);
        return {
          id: b.id,
          label: b.label,
          sublabel:
            matched.length > 0
              ? `${matched.length} · ${formatBytes(totalBytes)}`
              : '0',
          val,
          count: matched.length,
          barColor: b.barColor,
          statuses: b.statuses,
        };
      })
      .filter((b) => b.count > 0);

    const W = 1040;
    const H = Math.max(250, Math.min(360, 76 + midRaw.length * 42));
    const padY = 18;
    const usableH = H - padY * 2;

    const layoutCol = <
      T extends {
        id: string;
        label: string;
        sublabel: string;
        val: number;
        barColor: string;
        downloadItem?: DownloadItem;
      },
    >(
      items: T[],
      x: number,
      gap: number
    ): Array<NodeLayout & T> => {
      const denom = items.reduce((s, i) => s + Math.max(0.1 * totalMetric, i.val), 0) || 1;
      const avail = usableH - gap * Math.max(0, items.length - 1);
      let cursor = padY;
      return items.map((item) => {
        const w = Math.max(0.1 * totalMetric, item.val) / denom;
        const h = Math.max(28, avail * w);
        const pct = Math.round((item.val / totalMetric) * 100);
        const node: NodeLayout & T = {
          ...item,
          pct,
          x,
          y: cursor,
          h,
        };
        cursor += h + gap;
        return node;
      });
    };

    const leftNodes = layoutCol(sourcesRaw, 18, 12);
    const midNodes = layoutCol(midRaw, 445, 10);
    const rightNodes = layoutCol(outcomesRaw, W - 28, 12);

    const bands: RibbonBand[] = [];

    // Connect each individual download from its actual origin host (left) -> download bar (mid) -> its actual status (right)
    midNodes.forEach((mid) => {
      const item = mid.downloadItem;
      if (!item) {
        const fallbackSrc = leftNodes[leftNodes.length - 1];
        const fallbackOut = rightNodes[rightNodes.length - 1];
        if (fallbackSrc && fallbackOut) {
          bands.push({
            x1: fallbackSrc.x + 10,
            y1Top: fallbackSrc.y,
            y1Bot: fallbackSrc.y + fallbackSrc.h,
            x2: mid.x,
            y2Top: mid.y,
            y2Bot: mid.y + mid.h,
            fill: 'rgba(148, 163, 184, 0.08)',
            particleColor: '#9AAFC8',
          });
          bands.push({
            x1: mid.x + 10,
            y1Top: mid.y,
            y1Bot: mid.y + mid.h,
            x2: fallbackOut.x,
            y2Top: fallbackOut.y,
            y2Bot: fallbackOut.y + fallbackOut.h,
            fill: 'rgba(148, 163, 184, 0.08)',
            particleColor: '#9AAFC8',
          });
        }
        return;
      }

      const host = getHostLabel(item.finalUrl || item.url);
      const shortHost = host.length > 20 ? `${host.slice(0, 18)}…` : host;
      const srcNode = leftNodes.find((n) => n.label === shortHost) || leftNodes[0];
      const colors = getStatusColor(item.status);

      if (srcNode) {
        bands.push({
          x1: srcNode.x + 10,
          y1Top: srcNode.y + srcNode.h * 0.12,
          y1Bot: srcNode.y + srcNode.h * 0.88,
          x2: mid.x,
          y2Top: mid.y + 2,
          y2Bot: mid.y + mid.h - 2,
          fill: colors.fill,
          particleColor: colors.particle,
        });
      }

      const outNode =
        rightNodes.find((r) => r.statuses.includes(item.status)) || rightNodes[0];
      if (outNode) {
        bands.push({
          x1: mid.x + 10,
          y1Top: mid.y + 2,
          y1Bot: mid.y + mid.h - 2,
          x2: outNode.x,
          y2Top: outNode.y + outNode.h * 0.1,
          y2Bot: outNode.y + outNode.h * 0.9,
          fill: colors.fill,
          particleColor: colors.particle,
        });
      }
    });

    return { W, H, leftNodes, midNodes, rightNodes, bands };
  }, [scopedDownloads, metricMode]);

  useEffect(() => {
    if (!flowData) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const { W, H, bands } = flowData;
    if (bands.length === 0) return;

    const particleCount = Math.min(180, Math.max(70, bands.length * 10));
    const particles: StreamParticle[] = Array.from({ length: particleCount }).map((_, idx) => ({
      bandIdx: idx % bands.length,
      t: Math.random(),
      laneOffset: (Math.random() - 0.5) * 0.82,
      speed: 0.0016 + Math.random() * 0.0024,
      radius: 1.6 + Math.random() * 1.4,
    }));

    let animId = 0;

    const render = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const boost = activeSpeedBps > 0 ? 1.8 : 1;

      for (const p of particles) {
        if (!prefersReduced) {
          p.t += p.speed * boost;
          if (p.t > 1) {
            p.t = 0;
            p.bandIdx = Math.floor(Math.random() * bands.length);
            p.laneOffset = (Math.random() - 0.5) * 0.82;
          }
        }

        const b = bands[p.bandIdx];
        if (!b) continue;

        const y1Mid = (b.y1Top + b.y1Bot) * 0.5 + (b.y1Bot - b.y1Top) * p.laneOffset;
        const y2Mid = (b.y2Top + b.y2Bot) * 0.5 + (b.y2Bot - b.y2Top) * p.laneOffset;
        const cx1 = b.x1 + (b.x2 - b.x1) * 0.46;
        const cx2 = b.x1 + (b.x2 - b.x1) * 0.54;
        const u = 1 - p.t;

        const px =
          u * u * u * b.x1 +
          3 * u * u * p.t * cx1 +
          3 * u * p.t * p.t * cx2 +
          p.t * p.t * p.t * b.x2;
        const py =
          u * u * u * y1Mid +
          3 * u * u * p.t * y1Mid +
          3 * u * p.t * p.t * y2Mid +
          p.t * p.t * p.t * y2Mid;

        ctx.beginPath();
        ctx.arc(px, py, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = b.particleColor;
        ctx.shadowColor = b.particleColor;
        ctx.shadowBlur = 5;
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      if (!prefersReduced) {
        animId = requestAnimationFrame(render);
      }
    };

    render();
    return () => {
      if (animId) cancelAnimationFrame(animId);
    };
  }, [flowData, activeSpeedBps]);

  const heading = SCOPE_HEADINGS[scope];

  return (
    <section
      className="harmonai-hud-frame hud-brackets rounded-2xl p-5 space-y-3"
      aria-label="Live Transfer Stream"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-mono text-[#00D5FF] tracking-wide">
            {heading.kicker}
          </div>
          <h2 className="font-display text-base sm:text-lg font-semibold text-[#F5F8FF]">
            {heading.title}
          </h2>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#020813] border border-white/15">
          <button
            type="button"
            onClick={() => setMetricMode('progress')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              metricMode === 'progress'
                ? 'bg-[#F5F8FF] text-[#020813]'
                : 'text-[#9AAFC8] hover:text-[#F5F8FF]'
            }`}
          >
            Progress & Speed
          </button>
          <button
            type="button"
            onClick={() => setMetricMode('bytes')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              metricMode === 'bytes'
                ? 'bg-[#F5F8FF] text-[#020813]'
                : 'text-[#9AAFC8] hover:text-[#F5F8FF]'
            }`}
          >
            Data Volume
          </button>
        </div>
      </div>

      {!flowData ? (
        <div className="rounded-xl bg-[#040B16] border border-white/5 px-6 py-10 text-center space-y-3">
          <p className="text-sm font-medium text-[#F5F8FF]">
            No downloads in this stream yet.
          </p>
          <p className="text-xs text-[#9AAFC8] max-w-md mx-auto">
            Start a download from the URL bar or batch-add links in Link Grabber to see each individual file streaming live across its source host and status pipeline.
          </p>
          {onOpenLinkGrabber && (
            <button
              type="button"
              onClick={onOpenLinkGrabber}
              className="harmonai-primary-btn px-4 py-2 rounded-xl text-xs"
            >
              Open Link Grabber
            </button>
          )}
        </div>
      ) : (
        <div className="relative w-full overflow-hidden rounded-xl bg-[#040B16] border border-white/5">
          <div
            className="relative w-full"
            style={{ aspectRatio: `${flowData.W} / ${flowData.H}`, minHeight: '210px' }}
          >
            <svg
              viewBox={`0 0 ${flowData.W} ${flowData.H}`}
              className="absolute inset-0 w-full h-full"
              preserveAspectRatio="none"
            >
              {/* Wide proportional Sankey bands */}
              {flowData.bands.map((b, idx) => {
                const cx1 = b.x1 + (b.x2 - b.x1) * 0.46;
                const cx2 = b.x1 + (b.x2 - b.x1) * 0.54;
                const d = [
                  `M ${b.x1} ${b.y1Top}`,
                  `C ${cx1} ${b.y1Top}, ${cx2} ${b.y2Top}, ${b.x2} ${b.y2Top}`,
                  `L ${b.x2} ${b.y2Bot}`,
                  `C ${cx2} ${b.y2Bot}, ${cx1} ${b.y1Bot}, ${b.x1} ${b.y1Bot}`,
                  'Z',
                ].join(' ');
                return <path key={idx} d={d} fill={b.fill} />;
              })}

              {/* Left column: Actual Source Hosts */}
              {flowData.leftNodes.map((n) => (
                <g key={n.id}>
                  <rect x={n.x} y={n.y} width={10} height={n.h} rx={2} fill={n.barColor} />
                  <rect
                    x={n.x + 14}
                    y={Math.max(n.y, n.y + n.h / 2 - 17)}
                    width={162}
                    height={34}
                    rx={4}
                    fill="rgba(2, 8, 19, 0.78)"
                  />
                  <text
                    x={n.x + 22}
                    y={n.y + n.h / 2 - 1}
                    fill="#F5F8FF"
                    fontSize="12.5"
                    fontWeight="600"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {n.label}
                  </text>
                  <text
                    x={n.x + 22}
                    y={n.y + n.h / 2 + 13}
                    fill="#9AAFC8"
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {n.sublabel}
                  </text>
                </g>
              ))}

              {/* Center column: Individual Download Files */}
              {flowData.midNodes.map((n) => (
                <g
                  key={n.id}
                  onClick={() => {
                    if (n.downloadItem && onSelectDownload) {
                      onSelectDownload(n.downloadItem);
                    }
                  }}
                  className={n.downloadItem ? 'cursor-pointer' : ''}
                >
                  <rect x={n.x} y={n.y} width={10} height={n.h} rx={2} fill={n.barColor} />
                  <rect
                    x={n.x + 14}
                    y={Math.max(n.y, n.y + n.h / 2 - 17)}
                    width={196}
                    height={34}
                    rx={4}
                    fill="rgba(2, 8, 19, 0.86)"
                  />
                  <text
                    x={n.x + 22}
                    y={n.y + n.h / 2 - 1}
                    fill="#F5F8FF"
                    fontSize="12.5"
                    fontWeight="600"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {n.label}
                  </text>
                  <text
                    x={n.x + 22}
                    y={n.y + n.h / 2 + 13}
                    fill={n.downloadItem?.status === 'downloading' ? '#00D5FF' : '#9AAFC8'}
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {n.sublabel}
                  </text>
                </g>
              ))}

              {/* Right column: Actual Transfer States */}
              {flowData.rightNodes.map((n) => (
                <g key={n.id}>
                  <rect x={n.x} y={n.y} width={10} height={n.h} rx={2} fill={n.barColor} />
                  <rect
                    x={n.x - 166}
                    y={Math.max(n.y, n.y + n.h / 2 - 17)}
                    width={158}
                    height={34}
                    rx={4}
                    fill="rgba(2, 8, 19, 0.78)"
                  />
                  <text
                    x={n.x - 14}
                    y={n.y + n.h / 2 - 1}
                    textAnchor="end"
                    fill="#F5F8FF"
                    fontSize="12.5"
                    fontWeight="600"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {n.label}
                  </text>
                  <text
                    x={n.x - 14}
                    y={n.y + n.h / 2 + 13}
                    textAnchor="end"
                    fill="#9AAFC8"
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {n.sublabel}
                  </text>
                </g>
              ))}
            </svg>

            <canvas
              ref={canvasRef}
              className="pointer-events-none absolute inset-0 w-full h-full"
            />
          </div>
        </div>
      )}
    </section>
  );
}
