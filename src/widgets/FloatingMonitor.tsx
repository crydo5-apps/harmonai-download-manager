import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GripHorizontal,
  Minimize2,
  Pause,
  Pin,
  PinOff,
  Play,
  X,
} from 'lucide-react';
import type { DashboardSnapshot, WidgetSettings } from '../types/download';
import { formatBytes, formatEta, formatSpeed } from '../utils/format';
import { HarmonLogo } from '../components/HarmonLogo';

interface FloatingMonitorProps {
  snapshot: DashboardSnapshot;
  standalone?: boolean;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onPauseAll: () => void;
  onResumeAll: () => void;
  onOpenMain: () => void;
  onClose: () => void;
  onUpdateWidgetSettings: (partial: Partial<WidgetSettings>) => void;
}

export function FloatingMonitor({
  snapshot,
  standalone = false,
  onPause,
  onResume,
  onPauseAll,
  onResumeAll,
  onOpenMain,
  onClose,
  onUpdateWidgetSettings,
}: FloatingMonitorProps) {
  const widget = snapshot.settings.widget;
  const [expanded, setExpanded] = useState(widget.defaultMode === 'expanded');
  const [minimized, setMinimized] = useState(false);
  const [pos, setPos] = useState({ x: widget.x, y: widget.y });
  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    setPos({ x: widget.x, y: widget.y });
  }, [widget.x, widget.y]);

  const activeAndPaused = snapshot.downloads.filter(
    (d) => d.status === 'downloading' || d.status === 'analyzing' || d.status === 'paused' || d.status === 'queued'
  );
  const activeOnly = activeAndPaused.filter((d) => d.status === 'downloading');

  const totalBytes = activeAndPaused.reduce((s, d) => s + (d.totalBytes || 0), 0);
  const downloadedBytes = activeAndPaused.reduce((s, d) => s + (d.downloadedBytes || 0), 0);
  const overallPct = totalBytes > 0 ? Math.min(100, (downloadedBytes / totalBytes) * 100) : 0;

  const handlePointerDown = (e: React.PointerEvent) => {
    if (standalone) return;
    draggingRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - draggingRef.current.startX;
    const dy = e.clientY - draggingRef.current.startY;
    const nextX = Math.max(8, Math.min(window.innerWidth - 340, draggingRef.current.origX + dx));
    const nextY = Math.max(8, Math.min(window.innerHeight - 120, draggingRef.current.origY + dy));
    setPos({ x: nextX, y: nextY });
  };

  const handlePointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = null;
    onUpdateWidgetSettings({ x: Math.round(pos.x), y: Math.round(pos.y) });
  };

  const containerStyle = standalone
    ? { opacity: widget.opacity }
    : {
        right: 'auto',
        bottom: 'auto',
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        opacity: widget.opacity,
      };

  return (
    <aside
      aria-label="HarmonAI Floating Download Monitor"
      style={containerStyle}
      className={`${
        standalone ? 'w-full min-h-screen' : 'fixed z-40 w-[360px] max-w-[calc(100vw-16px)]'
      } harmonai-glass-elevated rounded-2xl overflow-hidden text-[#F5F8FF] select-none`}
    >
      {/* Drag / Title bar */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#030712]/70 border-b border-white/10 ${
          standalone ? '' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="w-4 h-4 text-[#9AAFC8] shrink-0" />
          <HarmonLogo variant="compact" className="scale-90 origin-left" />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onUpdateWidgetSettings({ alwaysOnTop: !widget.alwaysOnTop })}
            className={`p-1.5 rounded-lg transition-colors ${
              widget.alwaysOnTop
                ? 'text-[#00D5FF] bg-[#00D5FF]/10'
                : 'text-[#9AAFC8] hover:text-[#F5F8FF]'
            }`}
            title={widget.alwaysOnTop ? 'Always on top enabled' : 'Enable always on top'}
          >
            {widget.alwaysOnTop ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setMinimized((m) => !m)}
            className="p-1.5 rounded-lg text-[#9AAFC8] hover:text-[#F5F8FF] hover:bg-white/5"
            title={minimized ? 'Restore monitor' : 'Minimize monitor'}
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="p-1.5 rounded-lg text-[#9AAFC8] hover:text-[#F5F8FF] hover:bg-white/5"
            title={expanded ? 'Compact mode' : 'Expand monitor'}
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {!standalone && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#9AAFC8] hover:text-rose-400 hover:bg-rose-400/10"
              title="Hide floating monitor"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {!minimized && (
        <div className="p-3.5 space-y-3">
          {/* Compact metrics row */}
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-[#9AAFC8]">Global Speed</div>
              <div className="font-mono text-lg font-semibold text-[#00D5FF] tabular-nums">
                {formatSpeed(snapshot.stats.currentGlobalSpeedBps)}
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-[11px] text-[#9AAFC8]">Active / Queued</div>
              <div className="text-sm font-medium text-[#F5F8FF]">
                {activeOnly.length} active · {snapshot.queue.queuedCount} queued
              </div>
            </div>
          </div>

          {/* Overall progress bar */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-[#9AAFC8] font-mono tabular-nums mb-1">
              <span>Overall Progress</span>
              <span>{overallPct.toFixed(1)}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#030712] overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-200"
                style={{
                  width: `${overallPct}%`,
                  background: 'linear-gradient(90deg, #087BFF 0%, #00D5FF 100%)',
                }}
              />
            </div>
          </div>

          {/* Quick global actions */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onPauseAll}
                className="px-2.5 py-1.5 rounded-lg border border-white/10 text-xs text-[#F5F8FF] hover:border-[#00D5FF]/40 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Pause className="w-3.5 h-3.5 text-amber-400" />
                Pause All
              </button>
              <button
                type="button"
                onClick={onResumeAll}
                className="px-2.5 py-1.5 rounded-lg border border-white/10 text-xs text-[#F5F8FF] hover:border-[#00D5FF]/40 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 text-[#00D5FF]" />
                Resume All
              </button>
            </div>
            <button
              type="button"
              onClick={onOpenMain}
              className="px-2.5 py-1.5 rounded-lg bg-[#087BFF]/20 border border-[#087BFF]/40 text-xs text-[#00D5FF] hover:bg-[#087BFF]/30 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Main App
            </button>
          </div>

          {/* Expanded Mode: Individual transfers + opacity slider */}
          {expanded && (
            <div className="pt-2 border-t border-white/10 space-y-2.5">
              <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                {activeAndPaused.length === 0 ? (
                  <p className="text-xs text-[#9AAFC8] py-2 text-center">
                    No active or queued transfers.
                  </p>
                ) : (
                  activeAndPaused.map((d) => {
                    const pct =
                      d.totalBytes > 0
                        ? Math.min(100, (d.downloadedBytes / d.totalBytes) * 100)
                        : 0;
                    return (
                      <div key={d.id} className="p-2.5 rounded-lg bg-[#030712]/60 border border-white/5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#F5F8FF] truncate" title={d.filename}>
                            {d.filename}
                          </span>
                          {d.status === 'downloading' ? (
                            <button
                              type="button"
                              onClick={() => onPause(d.id)}
                              className="p-1 text-[#9AAFC8] hover:text-amber-300 shrink-0"
                              title="Pause"
                            >
                              <Pause className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onResume(d.id)}
                              className="p-1 text-[#00D5FF] hover:text-white shrink-0"
                              title="Resume"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="h-1 w-full rounded-full bg-white/5 overflow-hidden">
                          <div
                            className="h-full bg-[#00D5FF]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[#9AAFC8] font-mono tabular-nums">
                          <span>
                            {formatBytes(d.downloadedBytes)} / {d.totalBytes > 0 ? formatBytes(d.totalBytes) : '?'}
                          </span>
                          <span>
                            {d.status === 'downloading'
                              ? `${formatSpeed(d.speedBps)} · ${formatEta(d.etaSeconds)}`
                              : d.status}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-3">
                <span className="text-[11px] text-[#9AAFC8] whitespace-nowrap">Opacity</span>
                <input
                  type="range"
                  min={0.45}
                  max={1}
                  step={0.05}
                  value={widget.opacity}
                  onChange={(e) => onUpdateWidgetSettings({ opacity: Number(e.target.value) })}
                  aria-label="Floating monitor opacity"
                  className="w-full accent-[#00D5FF]"
                />
                <span className="font-mono text-[11px] text-[#F5F8FF] tabular-nums w-9 text-right">
                  {Math.round(widget.opacity * 100)}%
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
