import { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit3,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Info,
  Music,
  Package,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type { DownloadItem, DownloadStatus } from '../types/download';
import { formatBytes, formatEta, formatSpeed } from '../utils/format';

interface DownloadCardProps {
  item: DownloadItem;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onRestart: (id: string) => void;
  onDelete: (id: string, deleteFile: boolean) => void;
  onRename: (id: string, newName: string) => void;
  onViewDetails: (item: DownloadItem) => void;
  onCopyUrl: (url: string) => void;
}

function getCategoryIcon(category: string) {
  switch (category) {
    case 'Images':
      return ImageIcon;
    case 'Videos':
      return Film;
    case 'Audio':
      return Music;
    case 'Documents':
      return FileText;
    case 'Archives':
      return Archive;
    case 'Software':
      return Package;
    default:
      return FileText;
  }
}

function getStatusDisplay(status: DownloadStatus) {
  switch (status) {
    case 'downloading':
      return { label: 'Downloading', color: 'text-[#00D5FF]', Icon: Download };
    case 'analyzing':
      return { label: 'Analyzing', color: 'text-[#087BFF]', Icon: Clock };
    case 'queued':
      return { label: 'Queued', color: 'text-[#9AAFC8]', Icon: Clock };
    case 'paused':
      return { label: 'Paused', color: 'text-amber-400', Icon: Pause };
    case 'completed':
      return { label: 'Completed', color: 'text-emerald-400', Icon: CheckCircle2 };
    case 'failed':
      return { label: 'Failed', color: 'text-rose-400', Icon: AlertTriangle };
    case 'canceled':
      return { label: 'Canceled', color: 'text-slate-400', Icon: XCircle };
  }
}

export function DownloadCard({
  item,
  onPause,
  onResume,
  onCancel,
  onRestart,
  onDelete,
  onRename,
  onViewDetails,
  onCopyUrl,
}: DownloadCardProps) {
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(item.filename);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteFileToo, setDeleteFileToo] = useState(false);
  const [copied, setCopied] = useState(false);

  const CatIcon = getCategoryIcon(item.category);
  const statusInfo = getStatusDisplay(item.status);
  const StatusIcon = statusInfo.Icon;

  const pct =
    item.status === 'completed'
      ? 100
      : item.totalBytes > 0
        ? Math.min(100, (item.downloadedBytes / item.totalBytes) * 100)
        : 0;

  const handleCopy = () => {
    onCopyUrl(item.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleCommitRename = () => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== item.filename) {
      onRename(item.id, trimmed);
    }
    setRenaming(false);
  };

  return (
    <div className="harmonai-glass rounded-xl p-4 transition-colors duration-150 hover:border-[#00D5FF]/30">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Left: File identity & unboxed metadata */}
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-lg bg-[#071226] border border-[#00D5FF]/20 flex items-center justify-center shrink-0 text-[#00D5FF]">
            <CatIcon className="w-5 h-5" />
          </div>

          <div className="min-w-0 flex-1">
            {renaming ? (
              <div className="flex items-center gap-2 max-w-md">
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCommitRename();
                    if (e.key === 'Escape') {
                      setDraftName(item.filename);
                      setRenaming(false);
                    }
                  }}
                  aria-label="Rename downloaded file"
                  className="flex-1 bg-[#030712] border border-[#00D5FF]/40 rounded-lg px-2.5 py-1 text-sm text-[#F5F8FF] focus:outline-none focus:border-[#00D5FF]"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleCommitRename}
                  className="p-1.5 rounded-lg bg-[#087BFF]/20 text-[#00D5FF] hover:bg-[#087BFF]/30"
                  title="Save filename"
                >
                  <Check className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(item.filename);
                    setRenaming(false);
                  }}
                  className="p-1.5 rounded-lg bg-white/5 text-[#9AAFC8] hover:text-[#F5F8FF]"
                  title="Cancel rename"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <h3
                  className="font-medium text-[15px] text-[#F5F8FF] truncate"
                  title={item.filename}
                >
                  {item.filename}
                </h3>
              </div>
            )}

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9AAFC8]">
              <span className={`inline-flex items-center gap-1 font-medium ${statusInfo.color}`}>
                <StatusIcon className="w-3.5 h-3.5" />
                {statusInfo.label}
              </span>
              <span aria-hidden="true">·</span>
              <span>{item.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {item.totalBytes > 0
                  ? `${formatBytes(item.downloadedBytes)} / ${formatBytes(item.totalBytes)}`
                  : formatBytes(item.downloadedBytes)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {item.supportsRange && item.connections > 1
                  ? `${item.connections} segments`
                  : 'Single stream'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-[260px]" title={item.destinationDir}>
                {item.destinationDir}
              </span>
            </div>

            {item.errorMessage && (
              <p className="mt-1.5 text-xs text-rose-300/90 truncate" title={item.errorMessage}>
                {item.errorMessage}
              </p>
            )}
          </div>
        </div>

        {/* Right: Speed / ETA / Actions */}
        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 shrink-0">
          <div className="flex items-center gap-4 text-right font-mono tabular-nums">
            <div>
              <div className="text-xs text-[#9AAFC8]">Speed</div>
              <div className="text-sm font-medium text-[#F5F8FF]">
                {item.status === 'downloading' ? formatSpeed(item.speedBps) : '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#9AAFC8]">Remaining</div>
              <div className="text-sm font-medium text-[#F5F8FF]">
                {item.status === 'downloading' ? formatEta(item.etaSeconds) : '—'}
              </div>
            </div>
            <div className="min-w-[48px]">
              <div className="text-xs text-[#9AAFC8]">Progress</div>
              <div className="text-sm font-semibold text-[#00D5FF]">{pct.toFixed(1)}%</div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {(item.status === 'downloading' || item.status === 'analyzing' || item.status === 'queued') && (
              <button
                type="button"
                onClick={() => onPause(item.id)}
                className="p-2 rounded-lg text-[#9AAFC8] hover:text-[#00D5FF] hover:bg-white/5 transition-colors"
                title="Pause download"
                aria-label="Pause download"
              >
                <Pause className="w-4 h-4" />
              </button>
            )}

            {(item.status === 'paused' || item.status === 'failed' || item.status === 'canceled') && (
              <button
                type="button"
                onClick={() => onResume(item.id)}
                className="p-2 rounded-lg text-[#00D5FF] hover:bg-[#00D5FF]/10 transition-colors"
                title="Resume download"
                aria-label="Resume download"
              >
                <Play className="w-4 h-4" />
              </button>
            )}

            {(item.status === 'downloading' || item.status === 'queued' || item.status === 'paused') && (
              <button
                type="button"
                onClick={() => onCancel(item.id)}
                className="p-2 rounded-lg text-[#9AAFC8] hover:text-amber-300 hover:bg-white/5 transition-colors"
                title="Cancel download"
                aria-label="Cancel download"
              >
                <XCircle className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onRestart(item.id)}
              className="p-2 rounded-lg text-[#9AAFC8] hover:text-[#F5F8FF] hover:bg-white/5 transition-colors"
              title="Restart download"
              aria-label="Restart download"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            {item.status === 'completed' && (
              <a
                href={`/api/downloads/${encodeURIComponent(item.id)}/file`}
                download={item.filename}
                className="p-2 rounded-lg text-emerald-400 hover:bg-emerald-400/10 transition-colors"
                title="Open / Save file"
                aria-label="Open or save downloaded file"
              >
                <FolderOpen className="w-4 h-4" />
              </a>
            )}

            <button
              type="button"
              onClick={() => {
                setDraftName(item.filename);
                setRenaming(true);
              }}
              className="p-2 rounded-lg text-[#9AAFC8] hover:text-[#F5F8FF] hover:bg-white/5 transition-colors"
              title="Rename file"
              aria-label="Rename file"
            >
              <Edit3 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleCopy}
              className="p-2 rounded-lg text-[#9AAFC8] hover:text-[#00D5FF] hover:bg-white/5 transition-colors"
              title="Copy URL"
              aria-label="Copy source URL"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => onViewDetails(item)}
              className="p-2 rounded-lg text-[#9AAFC8] hover:text-[#F5F8FF] hover:bg-white/5 transition-colors"
              title="View details"
              aria-label="View download details"
            >
              <Info className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="p-2 rounded-lg text-[#9AAFC8] hover:text-rose-400 hover:bg-rose-400/10 transition-colors"
              title="Delete entry"
              aria-label="Delete download entry"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Progress bar + optional segment bars */}
      <div className="mt-3">
        <div className="h-1.5 w-full rounded-full bg-[#030712] overflow-hidden border border-white/5">
          <div
            className="h-full rounded-full transition-[width] duration-200"
            style={{
              width: `${pct}%`,
              background:
                item.status === 'failed'
                  ? '#F43F5E'
                  : item.status === 'completed'
                    ? 'linear-gradient(90deg, #10B981 0%, #00D5FF 100%)'
                    : item.status === 'paused'
                      ? '#F59E0B'
                      : 'linear-gradient(90deg, #087BFF 0%, #00D5FF 100%)',
            }}
          />
        </div>

        {item.segments.length > 1 && item.status === 'downloading' && (
          <div className="mt-1.5 grid gap-1" style={{ gridTemplateColumns: `repeat(${item.segments.length}, minmax(0, 1fr))` }}>
            {item.segments.map((seg) => {
              const segLen = seg.end >= seg.start ? seg.end - seg.start + 1 : 0;
              const segPct = segLen > 0 ? Math.min(100, (seg.downloaded / segLen) * 100) : 0;
              return (
                <div key={seg.index} className="h-1 rounded-sm bg-[#030712] overflow-hidden" title={`Segment ${seg.index + 1}: ${segPct.toFixed(0)}%`}>
                  <div
                    className="h-full bg-[#00D5FF]/70"
                    style={{ width: `${segPct}%` }}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Explicit delete confirmation bar */}
      {confirmDelete && (
        <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3 text-[#F5F8FF]">
            <span>Confirm removal of {item.filename}?</span>
            {item.status === 'completed' && (
              <label className="inline-flex items-center gap-1.5 text-[#9AAFC8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteFileToo}
                  onChange={(e) => setDeleteFileToo(e.target.checked)}
                  className="rounded border-white/20 bg-[#030712] text-[#00D5FF]"
                />
                Also delete file from disk
              </label>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setConfirmDelete(false);
                setDeleteFileToo(false);
              }}
              className="px-3 py-1.5 rounded-lg border border-white/10 text-[#9AAFC8] hover:text-[#F5F8FF] whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onDelete(item.id, deleteFileToo);
                setConfirmDelete(false);
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 hover:bg-rose-500/30 whitespace-nowrap"
            >
              Confirm Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
