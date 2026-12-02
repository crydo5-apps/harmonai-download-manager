import { useState } from 'react';
import { Globe, Minus, Pause, Play, Plus, Waves } from 'lucide-react';
import type { AppSettings, DashboardSnapshot } from '../types/download';
import { formatBytes, formatSpeed } from '../utils/format';
import { HudCircularGauges } from './HudCircularGauges';
import { WireframeTerrainCanvas, type VisualizerMode } from './WireframeTerrainCanvas';

interface CommandCockpitProps {
  snapshot: DashboardSnapshot;
  onToggleQueue: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
}

export function CommandCockpit({
  snapshot,
  onToggleQueue,
  onUpdateSettings,
}: CommandCockpitProps) {
  const [vizMode, setVizMode] = useState<VisualizerMode>('terrain');

  const downloads = snapshot.downloads;
  const activeDownloads = downloads.filter(
    (d) => d.status === 'downloading' || d.status === 'analyzing'
  );
  const completedCount = snapshot.stats.completedDownloads;
  const totalCount = downloads.length;

  const activeTotalBytes = activeDownloads.reduce((s, d) => s + (d.totalBytes || 0), 0);
  const activeDoneBytes = activeDownloads.reduce((s, d) => s + (d.downloadedBytes || 0), 0);
  const overallBatchPct =
    activeTotalBytes > 0
      ? Math.min(100, (activeDoneBytes / activeTotalBytes) * 100)
      : completedCount > 0
        ? 100
        : 0;

  const peakSpeedBps = Math.max(0, ...snapshot.stats.speedHistory, snapshot.stats.currentGlobalSpeedBps);

  // Category volume breakdown for left horizontal bars (ref1)
  const categoryStats = snapshot.categories
    .map((c) => {
      const items = downloads.filter((d) => d.category === c.name);
      const bytes = items.reduce((s, d) => s + Math.max(d.totalBytes, d.downloadedBytes), 0);
      return { name: c.name, count: items.length, bytes };
    })
    .sort((a, b) => b.bytes - a.bytes || b.count - a.count)
    .slice(0, 6);

  const maxCatVal = Math.max(
    1,
    ...categoryStats.map((c) => (c.bytes > 0 ? c.bytes : c.count))
  );

  // Segmented vs Single-stream ratio for right donut (ref1 / ref2)
  const rangeCount = downloads.filter((d) => d.supportsRange).length;
  const singleCount = Math.max(0, downloads.length - rangeCount);
  const rangePct = downloads.length > 0 ? Math.round((rangeCount / downloads.length) * 100) : 0;

  const maxSlots = snapshot.settings.download.maxSimultaneousDownloads;
  const speedCapKbps = snapshot.settings.download.maxSpeedKbps;

  const adjustMaxSlots = (delta: number) => {
    const next = Math.max(1, Math.min(10, maxSlots + delta));
    if (next !== maxSlots) {
      onUpdateSettings({
        download: { ...snapshot.settings.download, maxSimultaneousDownloads: next },
      }).catch(() => {});
    }
  };

  // Last 14 speed samples for dual-tone histogram (ref2)
  const histSamples = snapshot.stats.speedHistory.slice(-14);
  const histMax = Math.max(64 * 1024, ...histSamples, snapshot.stats.currentGlobalSpeedBps);

  return (
    <section
      className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch"
      aria-label="HarmonAI Command Cockpit"
    >
      {/* LEFT TELEMETRY COLUMN (ref1 left stack) */}
      <div className="xl:col-span-3 flex flex-col gap-3">
        {/* 2-up counter card */}
        <div className="harmonai-glass hud-brackets rounded-xl p-3.5 grid grid-cols-2 divide-x divide-white/10">
          <div className="pr-3">
            <div className="text-[11px] text-[#9AAFC8]">Total Jobs</div>
            <div className="font-mono text-2xl font-bold text-[#F5F8FF] tabular-nums mt-0.5">
              {totalCount}
            </div>
          </div>
          <div className="pl-3">
            <div className="text-[11px] text-[#9AAFC8]">Completed</div>
            <div className="font-mono text-2xl font-bold text-[#12E6C8] tabular-nums mt-0.5">
              {completedCount}
            </div>
          </div>
        </div>

        {/* Horizontal Category Bars */}
        <div className="harmonai-glass rounded-xl p-3.5 flex-1 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#F5F8FF]">Category Allocation</span>
            <span className="font-mono text-[11px] text-[#00D5FF] tabular-nums">
              {formatBytes(snapshot.stats.totalDownloadedBytes)}
            </span>
          </div>

          <div className="space-y-2">
            {categoryStats.map((cat) => {
              const raw = cat.bytes > 0 ? cat.bytes : cat.count;
              const widthPct = downloads.length > 0 ? Math.max(6, (raw / maxCatVal) * 100) : 6;
              return (
                <div key={cat.name} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9AAFC8] truncate">{cat.name}</span>
                    <span className="font-mono text-[#F5F8FF] tabular-nums">
                      {cat.bytes > 0 ? formatBytes(cat.bytes) : `${cat.count} files`}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-sm bg-[#020813] overflow-hidden">
                    <div
                      className="h-full rounded-sm"
                      style={{
                        width: `${widthPct}%`,
                        background: 'linear-gradient(90deg, #087BFF 0%, #12E6C8 100%)',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Segment Equalizer Matrix */}
        <div className="harmonai-glass rounded-xl p-3.5 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#9AAFC8]">Segment Worker Pulse</span>
            <span className="font-mono text-[#00D5FF] tabular-nums">
              {snapshot.settings.download.connectionsPerDownload} conn/file
            </span>
          </div>
          <div className="h-12 flex items-end justify-between gap-1 pt-1">
            {Array.from({ length: 16 }).map((_, i) => {
              const sample = snapshot.stats.speedHistory[i + 8] || 0;
              const pct =
                activeDownloads.length > 0
                  ? Math.max(18, Math.min(100, (sample / histMax) * 100 + ((i % 3) * 10)))
                  : 12 + ((i * 7) % 18);
              return (
                <div
                  key={i}
                  className="flex-1 rounded-t-sm transition-[height] duration-200"
                  style={{
                    height: `${pct}%`,
                    background:
                      i % 4 === 0
                        ? 'linear-gradient(180deg, #00D5FF 0%, rgba(8,123,255,0.2) 100%)'
                        : 'linear-gradient(180deg, #12E6C8 0%, rgba(18,230,200,0.15) 100%)',
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* CENTERPIECE HUD CONSOLE (ref1 center + ref2 glowing edge + ref3 orbital mode) */}
      <div className="xl:col-span-6 harmonai-hud-frame hud-brackets rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-mono text-[#00D5FF]">
              HarmonAI Core Telemetry Engine
            </div>
            <div className="text-xs text-[#9AAFC8] font-mono tabular-nums">
              Avg {formatSpeed(snapshot.stats.averageSpeedBps)} · Queue {snapshot.queue.running ? 'Active' : 'Paused'}
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#020813]/90 border border-[#00D5FF]/20">
            <button
              type="button"
              onClick={() => setVizMode('terrain')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                vizMode === 'terrain'
                  ? 'bg-[#087BFF]/35 text-[#00D5FF] border border-[#00D5FF]/35'
                  : 'text-[#9AAFC8] hover:text-[#F5F8FF]'
              }`}
            >
              <Waves className="w-3.5 h-3.5" />
              3D Wave Mesh
            </button>
            <button
              type="button"
              onClick={() => setVizMode('orbital')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                vizMode === 'orbital'
                  ? 'bg-[#087BFF]/35 text-[#00D5FF] border border-[#00D5FF]/35'
                  : 'text-[#9AAFC8] hover:text-[#F5F8FF]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              Orbital Core
            </button>
          </div>
        </div>

        <HudCircularGauges
          currentSpeedBps={snapshot.stats.currentGlobalSpeedBps}
          peakSpeedBps={peakSpeedBps}
          activeCount={snapshot.stats.activeDownloads}
          maxSimultaneous={maxSlots}
          overallProgressPct={overallBatchPct}
          freeBytes={snapshot.disk.freeBytes}
          totalDiskBytes={snapshot.disk.totalBytes}
          completedCount={completedCount}
        />

        <WireframeTerrainCanvas
          mode={vizMode}
          speedHistory={snapshot.stats.speedHistory}
          currentSpeedBps={snapshot.stats.currentGlobalSpeedBps}
          activeCount={snapshot.stats.activeDownloads}
          queuedCount={snapshot.queue.queuedCount}
          connectionsPerDownload={snapshot.settings.download.connectionsPerDownload}
        />

        {/* Lower Telemetry Range Bar (ref1 horizontal calibration strip) */}
        <div className="pt-1 flex flex-wrap items-center justify-between gap-4 border-t border-white/10">
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-lg font-bold text-[#00D5FF] tabular-nums">
              {overallBatchPct.toFixed(0)}%
            </span>
            <span className="text-[11px] text-[#9AAFC8]">Batch Progress</span>
          </div>

          <div className="flex-1 min-w-[160px] flex items-center gap-3">
            <span className="text-[11px] text-[#9AAFC8] whitespace-nowrap">Speed Cap</span>
            <input
              type="range"
              min={0}
              max={20480}
              step={512}
              value={speedCapKbps}
              onChange={(e) =>
                onUpdateSettings({
                  download: {
                    ...snapshot.settings.download,
                    maxSpeedKbps: Number(e.target.value),
                  },
                }).catch(() => {})
              }
              aria-label="Global bandwidth cap in KB/s"
              className="w-full accent-[#00D5FF]"
            />
          </div>

          <div className="flex items-baseline gap-2">
            <span className="font-mono text-sm font-semibold text-[#F5F8FF] tabular-nums">
              {speedCapKbps === 0 ? 'Unlimited' : `${(speedCapKbps / 1024).toFixed(1)} MB/s`}
            </span>
          </div>
        </div>
      </div>

      {/* RIGHT TELEMETRY COLUMN (ref1 & ref2 right stack) */}
      <div className="xl:col-span-3 flex flex-col gap-3">
        {/* Dual-tone Cyan/Magenta Throughput Histogram (ref2) */}
        <div className="harmonai-glass rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#F5F8FF]">Speed Histogram</span>
            <span className="font-mono text-[11px] text-[#D946EF] tabular-nums">
              {formatSpeed(snapshot.stats.currentGlobalSpeedBps)}
            </span>
          </div>

          <div className="h-24 flex items-end gap-1 pt-2 border-b border-white/10 pb-1">
            {histSamples.map((val, idx) => {
              const hPct = Math.max(8, Math.round((val / histMax) * 100));
              const isHigh = idx >= histSamples.length - 4;
              return (
                <div
                  key={idx}
                  className="flex-1 rounded-t-sm transition-[height] duration-200"
                  style={{
                    height: `${hPct}%`,
                    background: isHigh
                      ? 'linear-gradient(180deg, #D946EF 0%, #853EFF 100%)'
                      : 'linear-gradient(180deg, #00D5FF 0%, #087BFF 100%)',
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* Protocol Mode Donut (ref1 & ref2) */}
        <div className="harmonai-glass rounded-xl p-3.5 flex-1 flex items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[#F5F8FF]">Transfer Protocol</div>
            <div className="text-[11px] text-[#9AAFC8] font-mono tabular-nums">
              Range Segmented: <span className="text-[#00D5FF]">{rangeCount}</span>
            </div>
            <div className="text-[11px] text-[#9AAFC8] font-mono tabular-nums">
              Single Stream: <span className="text-[#853EFF]">{singleCount}</span>
            </div>
          </div>

          <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
            <svg width="80" height="80" viewBox="0 0 80 80">
              <circle
                cx="40"
                cy="40"
                r="30"
                fill="none"
                stroke="rgba(133, 62, 255, 0.3)"
                strokeWidth="8"
              />
              <circle
                cx="40"
                cy="40"
                r="30"
                fill="none"
                stroke="#00D5FF"
                strokeWidth="8"
                strokeDasharray={`${(rangePct / 100) * 188.5} 188.5`}
                strokeLinecap="round"
                transform="rotate(-90 40 40)"
              />
            </svg>
            <span className="absolute font-mono text-xs font-bold text-[#F5F8FF] tabular-nums">
              {rangePct}%
            </span>
          </div>
        </div>

        {/* Live Concurrency & Queue Control Console */}
        <div className="harmonai-glass rounded-xl p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-[#F5F8FF]">Max Parallel Slots</div>
              <div className="text-[11px] text-[#9AAFC8]">Simultaneous downloads</div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => adjustMaxSlots(-1)}
                className="p-1.5 rounded-lg bg-[#020813] border border-white/10 text-[#9AAFC8] hover:text-[#F5F8FF]"
                aria-label="Decrease simultaneous downloads"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-sm font-bold text-[#00D5FF] w-6 text-center tabular-nums">
                {maxSlots}
              </span>
              <button
                type="button"
                onClick={() => adjustMaxSlots(1)}
                className="p-1.5 rounded-lg bg-[#020813] border border-white/10 text-[#9AAFC8] hover:text-[#F5F8FF]"
                aria-label="Increase simultaneous downloads"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleQueue}
            className={`w-full py-2 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-2 border transition-colors ${
              snapshot.queue.running
                ? 'border-amber-400/40 bg-amber-400/10 text-amber-300 hover:bg-amber-400/20'
                : 'border-[#00D5FF]/45 bg-[#00D5FF]/15 text-[#00D5FF] hover:bg-[#00D5FF]/25'
            }`}
          >
            {snapshot.queue.running ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                Pause Active Queue
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                Resume Download Queue
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
