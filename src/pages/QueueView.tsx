import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Pause,
  Play,
  RotateCcw,
  Square,
} from 'lucide-react';
import type { DownloadItem, DownloadPriority, QueueState } from '../types/download';
import { formatBytes, formatEta, formatSpeed } from '../utils/format';

interface QueueViewProps {
  downloads: DownloadItem[];
  queue: QueueState;
  maxSimultaneous: number;
  onStartQueue: () => void;
  onPauseQueue: () => void;
  onStopQueue: () => void;
  onReorderQueue: (orderedIds: string[]) => void;
  onChangePriority: (id: string, priority: DownloadPriority) => void;
  onResume: (id: string) => void;
  onPause: (id: string) => void;
}

export function QueueView({
  downloads,
  queue,
  maxSimultaneous,
  onStartQueue,
  onPauseQueue,
  onStopQueue,
  onReorderQueue,
  onChangePriority,
  onResume,
  onPause,
}: QueueViewProps) {
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const queueItems = downloads.filter(
    (d) =>
      d.status === 'queued' ||
      d.status === 'downloading' ||
      d.status === 'analyzing' ||
      d.status === 'paused' ||
      d.status === 'failed'
  );

  const failedItems = downloads.filter((d) => d.status === 'failed');

  const moveItem = (index: number, delta: number) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= queueItems.length) return;
    const copy = [...queueItems];
    const [removed] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, removed);
    onReorderQueue(copy.map((i) => i.id));
  };

  const handleDrop = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    const fromIdx = queueItems.findIndex((i) => i.id === draggedId);
    const toIdx = queueItems.findIndex((i) => i.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const copy = [...queueItems];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    setDraggedId(null);
    onReorderQueue(copy.map((i) => i.id));
  };

  const retryAllFailed = () => {
    for (const item of failedItems) {
      onResume(item.id);
    }
  };

  return (
    <div className="space-y-6">
      <div className="harmonai-glass rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F5F8FF]">
            Download Queue & Concurrency
          </h2>
          <p className="text-xs text-[#9AAFC8] mt-0.5 font-mono tabular-nums">
            State: {queue.running ? 'Running' : queue.paused ? 'Paused' : 'Stopped'} · Active slots {queue.activeCount}/{maxSimultaneous} · {queue.queuedCount} queued
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onStartQueue}
            className="harmonai-primary-btn px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            Start Queue
          </button>
          <button
            type="button"
            onClick={onPauseQueue}
            className="px-3.5 py-2 rounded-xl border border-white/10 text-xs text-[#F5F8FF] hover:border-amber-400/50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Pause className="w-3.5 h-3.5 text-amber-400" />
            Pause Queue
          </button>
          <button
            type="button"
            onClick={onStopQueue}
            className="px-3.5 py-2 rounded-xl border border-white/10 text-xs text-[#F5F8FF] hover:border-rose-400/50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Square className="w-3.5 h-3.5 text-rose-400" />
            Stop Queue
          </button>
          {failedItems.length > 0 && (
            <button
              type="button"
              onClick={retryAllFailed}
              className="px-3.5 py-2 rounded-xl border border-[#00D5FF]/35 text-xs text-[#00D5FF] hover:bg-[#00D5FF]/10 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry Failed ({failedItems.length})
            </button>
          )}
        </div>
      </div>

      {queueItems.length === 0 ? (
        <div className="harmonai-glass rounded-2xl p-10 text-center">
          <p className="text-sm text-[#F5F8FF] font-medium">The download queue is empty.</p>
          <p className="text-xs text-[#9AAFC8] mt-1">
            Add links from the Dashboard URL bar or batch-import via Link Grabber.
          </p>
        </div>
      ) : (
        <div className="harmonai-glass rounded-2xl overflow-hidden divide-y divide-white/5">
          {queueItems.map((item, idx) => {
            const pct =
              item.totalBytes > 0
                ? Math.min(100, (item.downloadedBytes / item.totalBytes) * 100)
                : 0;

            return (
              <div
                key={item.id}
                draggable
                onDragStart={() => setDraggedId(item.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDrop(item.id)}
                className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.02]"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <GripVertical className="w-4 h-4 text-[#9AAFC8]/60 cursor-grab shrink-0" />
                  <span className="font-mono text-xs text-[#9AAFC8] tabular-nums w-6">
                    {idx + 1}.
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-[#F5F8FF] truncate">
                      {item.filename}
                    </div>
                    <div className="mt-0.5 text-xs text-[#9AAFC8] font-mono tabular-nums">
                      {item.status} · {formatBytes(item.downloadedBytes)} /{' '}
                      {item.totalBytes > 0 ? formatBytes(item.totalBytes) : '?'} ·{' '}
                      {pct.toFixed(1)}%
                      {item.status === 'downloading'
                        ? ` · ${formatSpeed(item.speedBps)} · ${formatEta(item.etaSeconds)}`
                        : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={item.priority}
                    onChange={(e) => onChangePriority(item.id, e.target.value as DownloadPriority)}
                    aria-label={`Priority for ${item.filename}`}
                    className="bg-[#030712] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-[#F5F8FF]"
                  >
                    <option value="high">High Priority</option>
                    <option value="normal">Normal Priority</option>
                    <option value="low">Low Priority</option>
                  </select>

                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, -1)}
                    className="p-1.5 rounded-lg text-[#9AAFC8] hover:text-[#F5F8FF] disabled:opacity-30"
                    title="Move up"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === queueItems.length - 1}
                    onClick={() => moveItem(idx, 1)}
                    className="p-1.5 rounded-lg text-[#9AAFC8] hover:text-[#F5F8FF] disabled:opacity-30"
                    title="Move down"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>

                  {item.status === 'downloading' ? (
                    <button
                      type="button"
                      onClick={() => onPause(item.id)}
                      className="p-1.5 rounded-lg text-amber-300 hover:bg-amber-400/10"
                      title="Pause"
                    >
                      <Pause className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onResume(item.id)}
                      className="p-1.5 rounded-lg text-[#00D5FF] hover:bg-[#00D5FF]/10"
                      title="Start / Resume"
                    >
                      <Play className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
