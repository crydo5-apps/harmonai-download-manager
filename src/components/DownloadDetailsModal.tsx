import { X } from 'lucide-react';
import type { DownloadItem } from '../types/download';
import { formatBytes, formatSpeed } from '../utils/format';

interface DownloadDetailsModalProps {
  item: DownloadItem | null;
  onClose: () => void;
}

export function DownloadDetailsModal({ item, onClose }: DownloadDetailsModalProps) {
  if (!item) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="details-modal-title"
    >
      <div className="harmonai-glass-elevated rounded-2xl w-full max-w-2xl p-6 max-h-[85vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/10">
          <div className="min-w-0">
            <h2 id="details-modal-title" className="font-display text-lg font-semibold text-[#F5F8FF] truncate">
              {item.filename}
            </h2>
            <p className="text-xs text-[#9AAFC8] mt-0.5">
              {item.category} · {item.mimeType} · {item.supportsRange ? 'HTTP Range Supported' : 'Single Stream'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#9AAFC8] hover:text-[#F5F8FF] hover:bg-white/5"
            aria-label="Close details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-[#9AAFC8]">Source URL</dt>
            <dd className="mt-0.5 font-mono text-xs text-[#F5F8FF] break-all">{item.url}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#9AAFC8]">Resolved Final URL</dt>
            <dd className="mt-0.5 font-mono text-xs text-[#F5F8FF] break-all">{item.finalUrl}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#9AAFC8]">Local File Path</dt>
            <dd className="mt-0.5 font-mono text-xs text-[#F5F8FF] break-all">{item.filePath}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#9AAFC8]">Size & Speed</dt>
            <dd className="mt-0.5 font-mono text-xs text-[#F5F8FF] tabular-nums">
              {formatBytes(item.downloadedBytes)} / {formatBytes(item.totalBytes)} · Avg {formatSpeed(item.avgSpeedBps)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#9AAFC8]">SHA-256 Checksum</dt>
            <dd className="mt-0.5 font-mono text-xs text-[#00D5FF] break-all">
              {item.sha256Actual || 'Pending completion'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#9AAFC8]">ETag / Last Modified</dt>
            <dd className="mt-0.5 font-mono text-xs text-[#9AAFC8] break-all">
              {item.etag || '—'} · {item.lastModified || '—'}
            </dd>
          </div>
        </dl>

        {item.segments.length > 0 && (
          <div className="mt-5 pt-4 border-t border-white/10">
            <h3 className="text-xs font-semibold text-[#9AAFC8] mb-2">
              Download Segments ({item.segments.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono tabular-nums">
                <thead>
                  <tr className="text-[#9AAFC8] border-b border-white/10">
                    <th className="py-1.5 pr-3">#</th>
                    <th className="py-1.5 pr-3">Byte Range</th>
                    <th className="py-1.5 pr-3">Downloaded</th>
                    <th className="py-1.5">State</th>
                  </tr>
                </thead>
                <tbody>
                  {item.segments.map((seg) => (
                    <tr key={seg.index} className="border-b border-white/5 text-[#F5F8FF]">
                      <td className="py-1.5 pr-3">{seg.index + 1}</td>
                      <td className="py-1.5 pr-3">
                        {seg.start} – {seg.end >= 0 ? seg.end : 'EOF'}
                      </td>
                      <td className="py-1.5 pr-3">{formatBytes(seg.downloaded)}</td>
                      <td className="py-1.5">{seg.completed ? 'Verified' : 'Active / Partial'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
